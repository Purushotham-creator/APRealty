const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const session = require('express-session');
const connectPgSimple = require('connect-pg-simple');
const helmet = require('helmet');
const multer = require('multer');
const { rateLimit } = require('express-rate-limit');
const { Pool } = require('pg');
const { hashPassword, normalizeUsername, validateEmail, validatePassword, validateUsername, verifyPassword } = require('./auth');
const { getVisibleState, mergeUserState } = require('./permissions');
const { getCustomerProjects, validateCustomerProfile } = require('./customer');

const SESSION_COOKIE = 'aprealty.sid';
const VALID_ROLES = new Set(['admin', 'employee']);
const CRM_ROLES = new Set(['admin', 'employee']);

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    active: user.active,
    createdAt: user.created_at
  };
}

function checkSameOrigin(req, res, next) {
  const origin = req.get('origin');
  const expected = `${req.protocol}://${req.get('host')}`;
  if (origin && origin !== expected) {
    return res.status(403).json({ error: 'Cross-origin requests are not allowed.' });
  }
  next();
}

async function initializeDatabase(pool, env = process.env) {
  if (!env.ADMIN_USERNAME || !env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
    throw new Error('ADMIN_USERNAME, ADMIN_PASSWORD, and SESSION_SECRET must be configured.');
  }
  if (env.SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 characters.');
  }
  const { username, error: usernameError } = validateUsername(env.ADMIN_USERNAME);
  if (usernameError) throw new Error(usernameError);
  const { password, error: passwordError } = validatePassword(env.ADMIN_PASSWORD, 16);
  if (passwordError) throw new Error(`Initial administrator ${passwordError}`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_users (
      id BIGSERIAL PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'employee', 'customer')),
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS crm_state (
      id SMALLINT PRIMARY KEY CHECK (id = 1),
      state JSONB NOT NULL,
      version BIGINT NOT NULL DEFAULT 0,
      updated_by BIGINT REFERENCES app_users(id),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS project_media (
      id UUID PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('image', 'video')),
      name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_name TEXT NOT NULL,
      created_by BIGINT REFERENCES app_users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const migrationClient = await pool.connect();
  try {
    await migrationClient.query('BEGIN');
    await migrationClient.query('SELECT pg_advisory_xact_lock(7440002)');
    await migrationClient.query('ALTER TABLE app_users DROP CONSTRAINT IF EXISTS app_users_role_check');
    await migrationClient.query(
      `ALTER TABLE app_users
       ADD CONSTRAINT app_users_role_check CHECK (role IN ('admin', 'employee', 'customer'))`
    );
    await migrationClient.query(`
      CREATE TABLE IF NOT EXISTS customer_profiles (
        user_id BIGINT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
        full_name TEXT NOT NULL,
        contact_number TEXT NOT NULL,
        email TEXT NOT NULL,
        requirement TEXT NOT NULL CHECK (requirement IN ('Plots', 'Forming land')),
        requirement_details JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await migrationClient.query(
      'CREATE UNIQUE INDEX IF NOT EXISTS customer_profiles_email_unique ON customer_profiles (LOWER(email))'
    );
    await migrationClient.query('COMMIT');
  } catch (error) {
    await migrationClient.query('ROLLBACK');
    throw error;
  } finally {
    migrationClient.release();
  }

  const passwordHash = await hashPassword(password);
  await pool.query(
    `INSERT INTO app_users (username, password_hash, role)
     VALUES ($1, $2, 'admin')
     ON CONFLICT (username) DO NOTHING`,
    [username, passwordHash]
  );
  await pool.query(
    `INSERT INTO crm_state (id, state, version)
     VALUES (1, '{"leads":[],"projects":[],"feedback":[]}'::jsonb, 0)
     ON CONFLICT (id) DO NOTHING`
  );
}

function createApp({
  pool,
  sessionSecret,
  production = process.env.NODE_ENV === 'production',
  sessionStore,
  mediaDirectory = process.env.MEDIA_DIR || path.join(__dirname, '..', 'data', 'media')
}) {
  const app = express();
  const PgSession = connectPgSimple(session);
  const resolvedMediaDirectory = path.resolve(mediaDirectory);
  fs.mkdirSync(resolvedMediaDirectory, { recursive: true });
  const acceptedMedia = {
    'image/jpeg': { kind:'image', extension:'.jpg' },
    'image/png': { kind:'image', extension:'.png' },
    'image/webp': { kind:'image', extension:'.webp' },
    'image/gif': { kind:'image', extension:'.gif' },
    'video/mp4': { kind:'video', extension:'.mp4' },
    'video/webm': { kind:'video', extension:'.webm' },
    'video/quicktime': { kind:'video', extension:'.mov' }
  };
  const upload = multer({
    storage:multer.diskStorage({
      destination:resolvedMediaDirectory,
      filename:(req,file,callback)=>{
        const type = acceptedMedia[file.mimetype];
        callback(null, `${crypto.randomUUID()}${type.extension}`);
      }
    }),
    limits:{fileSize:50*1024*1024,files:1},
    fileFilter:(req,file,callback)=>{
      if (!acceptedMedia[file.mimetype]) return callback(new Error('Choose a supported image or video file.'));
      callback(null,true);
    }
  });
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(express.json({ limit: '5mb' }));
  app.use(checkSameOrigin);
  app.use(session({
    name: SESSION_COOKIE,
    store: sessionStore || new PgSession({
      pool,
      tableName: 'user_sessions',
      createTableIfMissing: true,
      pruneSessionInterval: 15 * 60
    }),
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    proxy: production,
    cookie: {
      httpOnly: true,
      secure: 'auto',
      sameSite: 'strict',
      maxAge: 8 * 60 * 60 * 1000,
      path: '/'
    }
  }));

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many login attempts. Try again in 15 minutes.' }
  });
  const signupLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many account registrations. Try again later.' }
  });

  app.post('/api/auth/register', signupLimiter, async (req, res) => {
    const { email, error: emailError } = validateEmail(req.body?.email);
    const { password, error: passwordError } = validatePassword(req.body?.password);
    if (emailError || passwordError) {
      return res.status(400).json({ error:emailError || passwordError });
    }
    const existingProfile = await pool.query(
      'SELECT user_id FROM customer_profiles WHERE LOWER(email) = $1',
      [email]
    );
    if (existingProfile.rows[0]) {
      return res.status(409).json({ error:'An account already uses that email address.' });
    }
    const passwordHash = await hashPassword(password);
    const client = await pool.connect();
    let user;
    try {
      await client.query('BEGIN');
      const insertedUser = await client.query(
        `INSERT INTO app_users (username, password_hash, role)
         VALUES ($1, $2, 'customer')
         RETURNING id, username, role, active, created_at`,
        [email, passwordHash]
      );
      user = insertedUser.rows[0];
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      if (error.code === '23505') return res.status(409).json({ error:'An account already uses that email address.' });
      throw error;
    } finally {
      client.release();
    }
    res.status(201).json({ user:publicUser(user) });
  });

  async function requireUser(req, res, next) {
    if (!req.session.userId) return res.status(401).json({ error: 'Sign in to continue.' });
    const result = await pool.query(
      'SELECT id, username, role, active, created_at FROM app_users WHERE id = $1',
      [req.session.userId]
    );
    const user = result.rows[0];
    if (!user || !user.active) {
      req.session.destroy(() => {});
      return res.status(401).json({ error: 'This account is unavailable. Sign in again.' });
    }
    req.user = user;
    next();
  }

  function requireAdmin(req, res, next) {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access is required.' });
    next();
  }

  function requireCrmUser(req, res, next) {
    if (!CRM_ROLES.has(req.user.role)) return res.status(403).json({ error: 'CRM access is not available for this account.' });
    next();
  }

  function requireCustomer(req, res, next) {
    if (req.user.role !== 'customer') return res.status(403).json({ error: 'Customer portal access is required.' });
    next();
  }

  function publicCustomerProfile(row) {
    return {
      fullName:row.full_name,
      contactNumber:row.contact_number,
      username:row.username,
      email:row.email,
      requirement:row.requirement,
      requirementDetails:row.requirement_details
    };
  }

  app.get('/api/health', async (req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });

  app.post('/api/auth/login', loginLimiter, async (req, res, next) => {
    const identifier = String(req.body?.username || '');
    const validation = identifier.includes('@') ? validateEmail(identifier) : validateUsername(identifier);
    const username = validation.email || validation.username;
    const password = req.body?.password;
    if (validation.error || typeof password !== 'string' || password.length > 256) {
      return res.status(400).json({ error: 'Enter a valid username and password.' });
    }
    const result = await pool.query(
      `SELECT u.id, u.username, u.password_hash, u.role, u.active, u.created_at
       FROM app_users u
       LEFT JOIN customer_profiles cp ON cp.user_id = u.id
       WHERE LOWER(u.username) = $1 OR LOWER(cp.email) = $1
       ORDER BY CASE WHEN LOWER(u.username) = $1 THEN 0 ELSE 1 END
       LIMIT 1`,
      [normalizeUsername(username)]
    );
    const user = result.rows[0];
    if (!user || !user.active || !(await verifyPassword(password, user.password_hash))) {
      return res.status(401).json({ error: 'Incorrect username or password.' });
    }
    req.session.regenerate(error => {
      if (error) return next(error);
      req.session.userId = user.id;
      req.session.save(saveError => {
        if (saveError) return next(saveError);
        res.json({ user: publicUser(user) });
      });
    });
  });

  app.get('/api/auth/me', requireUser, (req, res) => {
    res.json({ user: publicUser(req.user) });
  });

  app.get('/api/customer/profile', requireUser, requireCustomer, async (req, res) => {
    const result = await pool.query(
      `SELECT cp.full_name, cp.contact_number, cp.email, cp.requirement,
              cp.requirement_details, u.username
       FROM customer_profiles cp JOIN app_users u ON u.id = cp.user_id
       WHERE cp.user_id = $1`,
      [req.user.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Customer profile not found.' });
    res.json({ profile:publicCustomerProfile(result.rows[0]) });
  });

  app.put('/api/customer/profile', requireUser, requireCustomer, async (req, res) => {
    const { profile, error } = validateCustomerProfile(req.body);
    if (error) return res.status(400).json({ error });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const account = await client.query(
        `UPDATE app_users SET username = $1
         WHERE id = $2 AND role = 'customer'
         RETURNING id`,
        [profile.username, req.user.id]
      );
      if (!account.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Customer account not found.' });
      }
      const updated = await client.query(
        `INSERT INTO customer_profiles
          (user_id, full_name, contact_number, email, requirement, requirement_details)
         VALUES ($6, $1, $2, $3, $4, $5::jsonb)
         ON CONFLICT (user_id) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           contact_number = EXCLUDED.contact_number,
           email = EXCLUDED.email,
           requirement = EXCLUDED.requirement,
           requirement_details = EXCLUDED.requirement_details,
           updated_at = NOW()
         RETURNING full_name, contact_number, email, requirement, requirement_details`,
        [profile.fullName, profile.contactNumber, profile.email, profile.requirement,
          JSON.stringify(profile.requirementDetails), req.user.id]
      );
      if (!updated.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Customer profile not found.' });
      }
      await client.query('COMMIT');
      res.json({ profile:publicCustomerProfile({...updated.rows[0],username:profile.username}) });
    } catch (error) {
      await client.query('ROLLBACK');
      if (error.code === '23505') return res.status(409).json({ error: 'An account already uses that email address.' });
      throw error;
    } finally {
      client.release();
    }
  });

  app.get('/api/customer/projects', requireUser, requireCustomer, async (req, res) => {
    const [profileResult, stateResult] = await Promise.all([
      pool.query(
        'SELECT requirement, requirement_details FROM customer_profiles WHERE user_id = $1',
        [req.user.id]
      ),
      pool.query("SELECT state->'projects' AS projects FROM crm_state WHERE id = 1")
    ]);
    if (!profileResult.rows[0]) return res.status(404).json({ error: 'Customer profile not found.' });
    if (!stateResult.rows[0]) return res.status(503).json({ error: 'CRM storage is not initialized.' });
    res.json({
      projects:getCustomerProjects(stateResult.rows[0].projects, {
        requirement:profileResult.rows[0].requirement,
        requirementDetails:profileResult.rows[0].requirement_details
      })
    });
  });

  app.post('/api/auth/logout', requireUser, (req, res, next) => {
    req.session.destroy(error => {
      if (error) return next(error);
      res.clearCookie(SESSION_COOKIE, {
        httpOnly: true,
        secure: req.secure,
        sameSite: 'strict',
        path: '/'
      });
      res.status(204).end();
    });
  });

  app.post('/api/auth/change-password', requireUser, async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    const validation = validatePassword(newPassword);
    if (typeof currentPassword !== 'string' || validation.error) {
      return res.status(400).json({ error: validation.error || 'Enter your current password.' });
    }
    const result = await pool.query('SELECT password_hash FROM app_users WHERE id = $1', [req.user.id]);
    if (!result.rows[0] || !(await verifyPassword(currentPassword, result.rows[0].password_hash))) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    const passwordHash = await hashPassword(newPassword);
    await pool.query('UPDATE app_users SET password_hash = $1 WHERE id = $2', [passwordHash, req.user.id]);
    await pool.query("DELETE FROM user_sessions WHERE sess->>'userId' = $1", [String(req.user.id)]);
    req.session.regenerate(error => {
      if (error) return res.status(500).json({ error: 'Password changed, but the session could not be renewed. Sign in again.' });
      req.session.userId = req.user.id;
      req.session.save(saveError => {
        if (saveError) return res.status(500).json({ error: 'Password changed, but the session could not be saved. Sign in again.' });
        res.json({ user: publicUser(req.user) });
      });
    });
  });

  app.get('/api/users', requireUser, requireAdmin, async (req, res) => {
    const result = await pool.query(
      'SELECT id, username, role, active, created_at FROM app_users ORDER BY created_at, id'
    );
    res.json({ users: result.rows.map(publicUser) });
  });

  app.post('/api/users', requireUser, requireAdmin, async (req, res) => {
    const { username, error: usernameError } = validateUsername(req.body?.username);
    const { password, error: passwordError } = validatePassword(req.body?.password);
    const role = req.body?.role;
    if (usernameError || passwordError || !VALID_ROLES.has(role)) {
      return res.status(400).json({ error: usernameError || passwordError || 'Choose admin or employee as the account role.' });
    }
    const passwordHash = await hashPassword(password);
    try {
      const result = await pool.query(
        `INSERT INTO app_users (username, password_hash, role)
         VALUES ($1, $2, $3)
         RETURNING id, username, role, active, created_at`,
        [username, passwordHash, role]
      );
      res.status(201).json({ user: publicUser(result.rows[0]) });
    } catch (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'That username already exists.' });
      throw error;
    }
  });

  app.patch('/api/users/:id/password', requireUser, requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const { password, error } = validatePassword(req.body?.password);
    if (!Number.isSafeInteger(id) || id < 1 || error) {
      return res.status(400).json({ error:error || 'Provide a valid account ID and password.' });
    }
    if (Number(req.user.id) === id) {
      return res.status(400).json({ error: 'Use Change your password to update your own password.' });
    }
    const passwordHash = await hashPassword(password);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query('UPDATE app_users SET password_hash = $1 WHERE id = $2 RETURNING id', [passwordHash, id]);
      if (!updated.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Account not found.' });
      }
      await client.query("DELETE FROM user_sessions WHERE sess->>'userId' = $1", [String(id)]);
      await client.query('COMMIT');
      res.status(204).end();
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });

  app.patch('/api/users/:id', requireUser, requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const active = req.body?.active;
    if (!Number.isSafeInteger(id) || id < 1 || typeof active !== 'boolean') {
      return res.status(400).json({ error: 'Provide a valid account ID and active state.' });
    }
    if (!active && Number(req.user.id) === id) {
      return res.status(400).json({ error: 'You cannot deactivate your own account.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(7440001)');
      const found = await client.query(
        'SELECT id, username, role, active, created_at FROM app_users WHERE id = $1 FOR UPDATE',
        [id]
      );
      const user = found.rows[0];
      if (!user) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Account not found.' });
      }
      if (!active && user.active && user.role === 'admin') {
        const admins = await client.query(
          "SELECT COUNT(*)::int AS count FROM app_users WHERE active = TRUE AND role = 'admin'"
        );
        if (admins.rows[0].count <= 1) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'The last active administrator cannot be deactivated.' });
        }
      }
      const updated = await client.query(
        'UPDATE app_users SET active = $1 WHERE id = $2 RETURNING id, username, role, active, created_at',
        [active, id]
      );
      await client.query('COMMIT');
      res.json({ user: publicUser(updated.rows[0]) });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });

  app.get('/api/state', requireUser, requireCrmUser, async (req, res) => {
    const result = await pool.query('SELECT state, version, updated_at FROM crm_state WHERE id = 1');
    if (!result.rows[0]) return res.status(503).json({ error: 'CRM storage is not initialized.' });
    res.json({
      state: getVisibleState(result.rows[0].state, req.user),
      version: Number(result.rows[0].version),
      updatedAt: result.rows[0].updated_at
    });
  });

  app.post('/api/media', requireUser, requireAdmin, upload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Choose an image or video to upload.' });
    const type = acceptedMedia[req.file.mimetype];
    const id = crypto.randomUUID();
    const name = path.basename(String(req.file.originalname || `project${type.extension}`)).slice(0, 180);
    try {
      await pool.query(
        `INSERT INTO project_media (id, kind, name, mime_type, file_name, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, type.kind, name, req.file.mimetype, req.file.filename, req.user.id]
      );
    } catch (error) {
      await fs.promises.unlink(req.file.path).catch(() => {});
      throw error;
    }
    res.status(201).json({
      media:{id,kind:type.kind,name,mimeType:req.file.mimetype,storage:'server'}
    });
  });

  app.get('/api/media/:id', requireUser, requireCrmUser, async (req, res) => {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).json({ error: 'Media not found.' });
    const result = await pool.query('SELECT file_name, mime_type FROM project_media WHERE id = $1', [req.params.id]);
    const media = result.rows[0];
    if (!media) return res.status(404).json({ error: 'Media not found.' });
    res.type(media.mime_type);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(media.file_name, { root:resolvedMediaDirectory }, error => {
      if (error && !res.headersSent) res.status(error.statusCode || 500).json({ error: 'Could not load project media.' });
    });
  });

  app.delete('/api/media/:id', requireUser, requireAdmin, async (req, res) => {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).json({ error: 'Media not found.' });
    const result = await pool.query('DELETE FROM project_media WHERE id = $1 RETURNING file_name', [req.params.id]);
    if (!result.rows[0]) return res.status(404).json({ error: 'Media not found.' });
    await fs.promises.unlink(path.join(resolvedMediaDirectory, result.rows[0].file_name));
    res.status(204).end();
  });

  app.put('/api/state', requireUser, requireCrmUser, async (req, res) => {
    const { state, version } = req.body || {};
    if (!state || !Array.isArray(state.leads) || !Array.isArray(state.projects) || !Array.isArray(state.feedback)
      || !Number.isSafeInteger(version) || version < 0) {
      return res.status(400).json({ error: 'CRM state or version is invalid.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const currentResult = await client.query('SELECT state, version FROM crm_state WHERE id = 1 FOR UPDATE');
      const current = currentResult.rows[0];
      if (!current) {
        await client.query('ROLLBACK');
        return res.status(503).json({ error: 'CRM storage is not initialized.' });
      }
      if (Number(current.version) !== version) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'CRM data changed in another session. Refresh to load the latest version before saving again.' });
      }

      let updatedState;
      try {
        updatedState = mergeUserState(current.state, state, req.user);
      } catch (error) {
        await client.query('ROLLBACK');
        return res.status(error.status || 400).json({ error:error.message });
      }
      const result = await client.query(
        `UPDATE crm_state
         SET state = $1::jsonb, version = version + 1, updated_by = $2, updated_at = NOW()
         WHERE id = 1
         RETURNING version, updated_at`,
        [JSON.stringify(updatedState), req.user.id]
      );
      await client.query('COMMIT');
      res.json({ version:Number(result.rows[0].version), updatedAt:result.rows[0].updated_at });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });

  app.use((error, req, res, next) => {
    console.error(error);
    if (res.headersSent) return next(error);
    if (error instanceof multer.MulterError) {
      return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({
        error:error.code === 'LIMIT_FILE_SIZE' ? 'Media files must be 50 MB or smaller.' : 'The media upload could not be processed.'
      });
    }
    if (error.message === 'Choose a supported image or video file.') {
      return res.status(400).json({ error:error.message });
    }
    if (error.status && error.status < 500) {
      return res.status(error.status).json({ error:error.message });
    }
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}

async function start() {
  const pool = new Pool();
  await initializeDatabase(pool);
  const app = createApp({
    pool,
    sessionSecret: process.env.SESSION_SECRET,
    production: process.env.NODE_ENV === 'production'
  });
  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, '0.0.0.0', () => console.log(`AP REALTY CRM listening on ${port}`));
  const shutdown = () => server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (require.main === module) {
  start().catch(error => {
    console.error('CRM server could not start:', error.message);
    process.exitCode = 1;
  });
}

module.exports = { createApp, initializeDatabase };
