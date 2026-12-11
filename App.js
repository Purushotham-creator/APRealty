import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, FlatList, Image, ImageBackground, KeyboardAvoidingView, Linking, Modal, Platform, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useVideoPlayer, VideoView } from 'expo-video';
const { extractIndianPhoneNumbers, getLocalDateTime, normalizeIndianPhone, updateCallReminders } = require('./leadWorkflow');
const { plotFacings, plotPhases, plotStatuses, sourcePlotStatuses, sourcePlotStatusColors, formatPlotFacing, classifySourcePlotStatus, getAvailableProjectPlots, summarizePlots, validatePlot, applyProjectApprovalDefaults, getProjectPlotPrice, summarizeProjectInventory, calculatePlotMeasurements, formatPlotMeasurements } = require('./projectWorkflow');
const { STATUS_OPTIONS: plotImportStatuses, parsePlotDelimitedText, parsePlotJsonText, parsePlotPdfPages } = require('./plotDocumentWorkflow');
const { deleteProjectMedia, loadProjectMedia, saveProjectMedia } = require('./projectMediaStore');
const { crmRequest } = require('./crmApi');
const anjaniSrikaramImport = require('./anjaniSrikaramLayout.json');

const GOLD = '#D7B56D';
const BG = '#090909';
const PANEL = '#151515';
const MUTED = '#929292';
const KEY = '@ap-realty-crm-v1';
const PROFILE_IMAGE = require('./assets/ap-realty-profile.jpg');
const COVER_IMAGE = require('./assets/ap-realty-cover.jpg');
const initialLeads = [
  { id: 'L-1001', name: 'Ravi Kumar', phone: '9876543210', source: 'Facebook Ads', project: 'Sri Sai Krishna Nagar', budget: '₹15–20 Lakhs', status: 'New', nextFollowUp: '2026-12-12', notes: 'Interested in east-facing plot' },
  { id: 'L-1002', name: 'Lakshmi Devi', phone: '9123456780', source: 'WhatsApp', project: 'Siri Gardens', budget: '₹20–25 Lakhs', status: 'Contacted', nextFollowUp: '2026-12-13', notes: 'Call after 5 PM' },
  { id: 'L-1003', name: 'Suresh Reddy', phone: '9988776655', source: 'Website', project: 'ISKON CITY II', budget: '₹10–15 Lakhs', status: 'Site Visit', nextFollowUp: '2026-12-14', notes: 'Family site visit requested' }
];
const projectsSeed = [
  { id: 'P-01', name: 'Sri Sai Krishna Nagar', location: 'Sullurpet', type: 'Premium Open Plots', status: 'Active' },
  { id: 'P-02', name: 'Siri Gardens', location: 'Allipuram, Nellore', type: 'Residential Plots', status: 'Active' },
  { id: 'P-03', name: 'ISKON CITY II', location: 'Nellore–Podalakuru', type: 'Integrated Township', status: 'Active' }
];
const statuses = ['New', 'Contacted', 'Interested', 'Site Visit', 'Negotiation', 'Booked', 'Lost'];
const callOutcomes = ['No answer', 'Connected', 'Call back requested', 'Interested', 'Not interested', 'Wrong number'];
const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const createEmptyCustomerDraft = () => ({
  fullName:'',
  contactNumber:'',
  username:'',
  email:'',
  password:'',
  requirement:'Plots',
  requirementDetails:{
    plotSize:'',
    landSize:'',
    landType:'Padi',
    intendedUse:'Forming',
    otherUse:'',
    location:'',
    budget:'',
    visitTimeline:'Within 1 month'
  }
});

function Btn({ title, onPress, outline=false, small=false, icon, disabled=false }) {
  return <TouchableOpacity disabled={disabled} onPress={onPress} style={[styles.btn, outline && styles.btnOutline, small && styles.btnSmall, disabled && {opacity:0.6}]} activeOpacity={0.8}>{icon && <Ionicons name={icon} size={16} color={GOLD} style={{marginRight:6}}/>}<Text style={[styles.btnText, outline && {color:GOLD}, small && {fontSize:12}]}>{title}</Text></TouchableOpacity>;
}
function Field({ label, value, onChangeText, placeholder, keyboardType='default', multiline=false, secureTextEntry=false, autoCapitalize='sentences' }) {
  return <View style={{marginBottom:13}}><Text style={styles.fieldLabel}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder || label} placeholderTextColor="#666" keyboardType={keyboardType} multiline={multiline} secureTextEntry={secureTextEntry} autoCapitalize={autoCapitalize} style={[styles.input, multiline && {height:78,textAlignVertical:'top'}]} /></View>;
}
function Pill({ text, active, onPress }) { return <TouchableOpacity onPress={onPress} style={[styles.pill, active && styles.pillActive]}><Text style={[styles.pillText, active && {color:'#090909'}]}>{text}</Text></TouchableOpacity>; }
function ProjectVideo({ uri, style }) {
  const player = useVideoPlayer(uri, instance => { instance.loop = false; });
  return <VideoView player={player} style={style} nativeControls contentFit="contain"/>;
}

export default function App() {
  const { width: viewportWidth } = useWindowDimensions();
  const coverWidth = Math.min(900, Math.max(0, viewportWidth - 36));
  const coverHeight = coverWidth / 3;
  const [tab, setTab] = useState('Home');
  const [leads, setLeads] = useState(initialLeads);
  const [projects, setProjects] = useState(projectsSeed);
  const [feedback, setFeedback] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [authUser, setAuthUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [customerDraft, setCustomerDraft] = useState(createEmptyCustomerDraft);
  const [portalProfile, setPortalProfile] = useState(null);
  const [portalProjects, setPortalProjects] = useState([]);
  const [portalReady, setPortalReady] = useState(false);
  const [portalBusy, setPortalBusy] = useState(false);
  const [portalError, setPortalError] = useState('');
  const [portalNotice, setPortalNotice] = useState('');
  const [syncError, setSyncError] = useState('');
  const [users, setUsers] = useState([]);
  const [userDraft, setUserDraft] = useState({username:'',password:'',role:'employee'});
  const [resetUserId, setResetUserId] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [passwordDraft, setPasswordDraft] = useState({currentPassword:'',newPassword:''});
  const stateVersion = useRef(0);
  const lastSavedSnapshot = useRef('');
  const saveQueue = useRef(Promise.resolve());
  const syncBlocked = useRef(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [ocrModal, setOcrModal] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrRows, setOcrRows] = useState([]);
  const [ocrImageUri, setOcrImageUri] = useState('');
  const [feedbackModal, setFeedbackModal] = useState(false);
  const [feedbackForm, setFeedbackForm] = useState({leadId:'',customerName:'',phone:'',project:'',rating:5,message:'',testimonialPermission:false});
  const [form, setForm] = useState({ name:'', phone:'', source:'Photo import', project:'', budget:'', status:'New', nextFollowUp:'', notes:'', photoUri:'', propertyInterest:'', preferredLocation:'', purchaseTimeline:'', preferredCallTime:'', consentStatus:'Unknown', doNotCall:false, callOutcome:'', callNotes:'' });
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [projectModal, setProjectModal] = useState(false);
  const [projectDraft, setProjectDraft] = useState(null);
  const [projectOriginalMedia, setProjectOriginalMedia] = useState([]);
  const [newProjectMedia, setNewProjectMedia] = useState([]);
  const [mediaUris, setMediaUris] = useState({});
  const [mapViewerVisible, setMapViewerVisible] = useState(false);
  const [plotModal, setPlotModal] = useState(false);
  const [plotDraft, setPlotDraft] = useState(null);
  const [editingPlotId, setEditingPlotId] = useState('');
  const [plotImportModal, setPlotImportModal] = useState(false);
  const [plotImportBusy, setPlotImportBusy] = useState(false);
  const [plotImportProjectId, setPlotImportProjectId] = useState('');
  const [plotImportRows, setPlotImportRows] = useState([]);
  const [plotImportFileName, setPlotImportFileName] = useState('');
  const [plotSearch, setPlotSearch] = useState('');
  const [plotDisplayLimit, setPlotDisplayLimit] = useState(100);
  const [pricePulse] = useState(() => new Animated.Value(0));

  const migrateLocalMedia = async projectsToMigrate => {
    const references = projectsToMigrate.flatMap(project=>[project.coverMedia,...(project.media||[])]).filter(reference=>reference?.storage==='indexeddb');
    const replacements = new Map();
    for (const reference of new Map(references.map(item=>[item.id,item])).values()) {
      const uri = await loadProjectMedia(reference);
      try {
        const uploaded = await saveProjectMedia({uri,fileName:reference.name,mimeType:reference.mimeType},reference.kind);
        replacements.set(reference.id,uploaded);
      } finally {
        if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
      }
    }
    return projectsToMigrate.map(project=>({
      ...project,
      coverMedia:replacements.get(project.coverMedia?.id)||project.coverMedia,
      media:(project.media||[]).map(reference=>replacements.get(reference.id)||reference)
    }));
  };
  const loadServerState = async ({ allowLocalMigration = false } = {}) => {
    let remote = await crmRequest('/api/state');
    let state = remote.state;
    if (allowLocalMigration && remote.version === 0) {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) {
        if (authUser.role !== 'admin') {
          throw new Error('An administrator must sign in first to migrate existing local CRM data.');
        }
        const local = JSON.parse(raw);
        if (!Array.isArray(local.leads) || !Array.isArray(local.projects) || !Array.isArray(local.feedback)) {
          throw new Error('Saved local CRM data could not be migrated because its format is invalid.');
        }
        state = {
          leads:local.leads.map(lead=>({...lead,ownerId:lead.ownerId||authUser.id})),
          projects:await migrateLocalMedia(local.projects),
          feedback:local.feedback
        };
        const saved = await crmRequest('/api/state', { method:'PUT', body:{state,version:remote.version} });
        remote = {...remote,version:saved.version};
      }
    }
    const loadedState = {
      leads:Array.isArray(state.leads)?state.leads:[],
      projects:(Array.isArray(state.projects)?state.projects:[]).map(applyProjectApprovalDefaults),
      feedback:Array.isArray(state.feedback)?state.feedback:[]
    };
    stateVersion.current = remote.version;
    lastSavedSnapshot.current = JSON.stringify(loadedState);
    syncBlocked.current = false;
    setSyncError('');
    setLeads(loadedState.leads);
    setProjects(loadedState.projects);
    setFeedback(loadedState.feedback);
    setLoaded(true);
  };
  const loadUsers = async () => {
    const result = await crmRequest('/api/users');
    setUsers(result.users);
  };
  const loadCustomerPortal = async user => {
    let profile = null;
    let matchingProjects = [];
    try {
      const profileResult = await crmRequest('/api/customer/profile');
      profile = profileResult.profile;
    } catch (error) {
      if (error.status !== 404) throw error;
    }
    if (profile) {
      const projectsResult = await crmRequest('/api/customer/projects');
      matchingProjects = projectsResult.projects;
    }
    const emptyDraft = createEmptyCustomerDraft();
    const accountEmail = String(user.username || '').includes('@') ? user.username : '';
    setPortalProfile(profile);
    setCustomerDraft(profile
      ? {
          ...emptyDraft,
          ...profile,
          password:'',
          requirementDetails:{...emptyDraft.requirementDetails,...profile.requirementDetails}
        }
      : {...emptyDraft,email:accountEmail,username:user.username});
    setPortalProjects(matchingProjects);
    setPortalError('');
    setPortalNotice('');
    setPortalReady(true);
  };
  const refreshServerState = async () => {
    await saveQueue.current;
    await loadServerState();
  };
  const signIn = async () => {
    setAuthBusy(true);
    setAuthError('');
    setAuthNotice('');
    let sessionEstablished = false;
    try {
      const result = await crmRequest('/api/auth/login', {
        method:'POST',
        body:{username:loginUsername,password:loginPassword}
      });
      sessionEstablished = true;
      setAuthUser(result.user);
      if (result.user.role === 'customer') {
        await loadCustomerPortal(result.user);
      } else {
        await loadServerState({allowLocalMigration:result.user.role==='admin'});
        if (result.user.role === 'admin') await loadUsers();
      }
      setLoginPassword('');
    } catch (error) {
      let message = error.message || 'Could not sign in.';
      if (sessionEstablished) {
        try {
          await crmRequest('/api/auth/logout', {method:'POST'});
        } catch (logoutError) {
          message = `${message} Sign-out also failed: ${logoutError.message}`;
        }
      }
      setAuthUser(null);
      setPortalReady(false);
      setPortalProfile(null);
      setPortalProjects([]);
      setCustomerDraft(createEmptyCustomerDraft());
      setAuthError(message);
    } finally {
      setAuthBusy(false);
    }
  };
  const signOut = async () => {
    try {
      await crmRequest('/api/auth/logout', {method:'POST'});
      setAuthError('');
    } catch (error) {
      setAuthError(`Sign-out could not be confirmed: ${error.message}`);
    } finally {
      syncBlocked.current = true;
      setAuthUser(null);
      setLoaded(false);
      setLeads([]);
      setProjects([]);
      setFeedback([]);
      setUsers([]);
      setPortalReady(false);
      setPortalProfile(null);
      setPortalProjects([]);
      setCustomerDraft(createEmptyCustomerDraft());
    }
  };
  const updateCustomerRequirement = requirement => setCustomerDraft(old=>({...old,requirement}));
  const updateCustomerRequirementDetail = (key,value) => setCustomerDraft(old=>({
    ...old,
    requirementDetails:{...old.requirementDetails,[key]:value}
  }));
  const registerCustomer = async () => {
    setAuthBusy(true);
    setAuthError('');
    setAuthNotice('');
    try {
      const email = customerDraft.email.trim().toLowerCase();
      const result = await crmRequest('/api/auth/register', {
        method:'POST',
        body:{email,password:customerDraft.password}
      });
      setLoginUsername(result.user.username);
      setLoginPassword('');
      setCustomerDraft(createEmptyCustomerDraft());
      setAuthMode('login');
      setAuthNotice('Your account is ready. Sign in with your email and password to complete your customer details.');
    } catch (error) {
      setAuthError(error.message || 'Could not create your account.');
    } finally {
      setAuthBusy(false);
    }
  };
  const saveCustomerProfile = async () => {
    setPortalBusy(true);
    setPortalError('');
    setPortalNotice('');
    let profileSaved = false;
    try {
      const result = await crmRequest('/api/customer/profile', {
        method:'PUT',
        body:customerDraft
      });
      profileSaved = true;
      setPortalProfile(result.profile);
      setCustomerDraft(old=>({...old,...result.profile,password:'',requirementDetails:{...old.requirementDetails,...result.profile.requirementDetails}}));
      setAuthUser(old=>({...old,username:result.profile.username}));
      const projectsResult = await crmRequest('/api/customer/projects');
      setPortalProjects(projectsResult.projects);
      const count = projectsResult.projects.length;
      setPortalNotice(`Your details are saved. ${count} suitable project${count===1?'':'s'} ${count===1?'is':'are'} available below.`);
    } catch (error) {
      if (profileSaved) {
        setPortalNotice(`Your details were saved, but matching projects could not be loaded: ${error.message}`);
      } else {
        setPortalError(error.message || 'Could not save your customer details.');
      }
    } finally {
      setPortalBusy(false);
    }
  };
  const createUser = async () => {
    try {
      const result = await crmRequest('/api/users', {method:'POST',body:userDraft});
      setUsers(old=>[...old,result.user]);
      setUserDraft({username:'',password:'',role:'employee'});
      Alert.alert('Account created', `Created the ${result.user.role} account "${result.user.username}".`);
    } catch (error) {
      Alert.alert('Could not create account', error.message);
    }
  };
  const setUserActive = async user => {
    try {
      const result = await crmRequest(`/api/users/${user.id}`, {method:'PATCH',body:{active:!user.active}});
      setUsers(old=>old.map(item=>item.id===result.user.id?result.user:item));
    } catch (error) {
      Alert.alert('Could not update account', error.message);
    }
  };
  const resetUserPassword = async () => {
    try {
      await crmRequest(`/api/users/${resetUserId}/password`, {method:'PATCH',body:{password:resetPassword}});
      setResetUserId('');
      setResetPassword('');
      Alert.alert('Password reset', 'The account password was updated and its existing sessions were signed out.');
    } catch (error) {
      Alert.alert('Could not reset password', error.message);
    }
  };
  const changePassword = async () => {
    try {
      await crmRequest('/api/auth/change-password', {method:'POST',body:passwordDraft});
      setPasswordDraft({currentPassword:'',newPassword:''});
      Alert.alert('Password updated', 'Your password has been changed.');
    } catch (error) {
      Alert.alert('Could not change password', error.message);
    }
  };
  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      try {
        const result = await crmRequest('/api/auth/me');
        if (!active) return;
        setAuthUser(result.user);
        if (result.user.role === 'customer') {
          await loadCustomerPortal(result.user);
        } else {
          await loadServerState({allowLocalMigration:result.user.role==='admin'});
          if (active && result.user.role === 'admin') await loadUsers();
        }
      } catch (error) {
        if (active && error.status !== 401) {
          setAuthError(error.message || 'Could not connect to CRM server.');
          setAuthUser(null);
          setPortalReady(false);
        }
      } finally {
        if (active) setAuthChecking(false);
      }
    };
    restoreSession();
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (tab !== 'Projects' || !selectedProjectId) return undefined;
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(pricePulse, { toValue: 1, duration: 900, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(pricePulse, { toValue: 0, duration: 900, useNativeDriver: Platform.OS !== 'web' })
    ]));
    pulse.start();
    return () => pulse.stop();
  }, [pricePulse, selectedProjectId, tab]);
  useEffect(() => {
    if (!loaded || !authUser || authUser.role==='customer') return;
    const state = { leads, projects, feedback };
    const snapshot = JSON.stringify(state);
    if (snapshot === lastSavedSnapshot.current) return;
    saveQueue.current = saveQueue.current.then(async () => {
      if (syncBlocked.current || !authUser) return;
      try {
        const result = await crmRequest('/api/state', {
          method:'PUT',
          body:{state,version:stateVersion.current}
        });
        stateVersion.current = result.version;
        lastSavedSnapshot.current = snapshot;
        setSyncError('');
      } catch (error) {
        if (error.status === 401) {
          syncBlocked.current = true;
          setAuthUser(null);
          setLoaded(false);
        } else {
          syncBlocked.current = true;
          setSyncError(error.message || 'CRM changes could not be synchronized.');
          Alert.alert(error.status === 409 ? 'CRM changed elsewhere' : 'CRM sync failed', error.message || 'Changes were not saved to the server.');
        }
      }
    });
  }, [leads, projects, feedback, loaded, authUser]);
  useEffect(() => {
    if (!loaded) return undefined;
    let active = true;
    const resolvedUris = [];
    const references = projects.flatMap(project => [project.coverMedia, ...(project.media || [])]).filter(Boolean);
    const uniqueReferences = [...new Map(references.map(reference => [reference.id, reference])).values()];
    Promise.all(uniqueReferences.map(async reference => [reference.id, await loadProjectMedia(reference)]))
      .then(entries => {
        if (!active) {
          if (Platform.OS === 'web') entries.map(([, uri]) => uri).filter(uri => uri.startsWith('blob:')).forEach(uri => URL.revokeObjectURL(uri));
          return;
        }
        resolvedUris.push(...entries.map(([, uri]) => uri));
        setMediaUris(Object.fromEntries(entries));
      })
      .catch(error => { if (active) Alert.alert('Project media unavailable', error.message || 'Could not load saved project media.'); });
    return () => {
      active = false;
      if (Platform.OS === 'web') resolvedUris.filter(uri => uri.startsWith('blob:')).forEach(URL.revokeObjectURL);
    };
  }, [projects, loaded]);
  useEffect(() => {
    if (!loaded || Platform.OS !== 'web' || typeof window === 'undefined' || !('Notification' in window)) return undefined;
    const timers = [];
    leads.forEach(lead => {
      if (lead.doNotCall) return;
      const reminders = (lead.reminders || []).filter(reminder => reminder.status === 'pending');
      const manualDate = lead.nextFollowUp ? new Date(`${lead.nextFollowUp}T10:00:00`) : null;
      const scheduled = reminders.length ? reminders : manualDate && !Number.isNaN(manualDate.getTime()) ? [{ label: 'Scheduled follow-up', scheduledAt: manualDate.toISOString() }] : [];
      scheduled.forEach(reminder => {
        const delay = new Date(reminder.scheduledAt).getTime() - Date.now();
        if (delay <= 0 || delay > 2147483647) return;
        timers.push(setTimeout(() => {
          if (window.Notification.permission === 'granted') {
            new window.Notification('AP Realty follow-up', { body: `${reminder.label}: call ${lead.name || lead.phone}` });
          }
        }, delay));
      });
    });
    return () => timers.forEach(clearTimeout);
  }, [leads, loaded]);

  const counts = useMemo(() => ({ total: leads.length, new: leads.filter(x=>x.status==='New').length, visits: leads.filter(x=>x.status==='Site Visit').length, booked: leads.filter(x=>x.status==='Booked').length }), [leads]);
  const visibleLeads = useMemo(() => leads.filter(l => (filter==='All' || l.status===filter) && `${l.name || ''} ${l.phone || ''} ${l.project || ''}`.toLowerCase().includes(search.toLowerCase())), [leads, filter, search]);
  const followUps = useMemo(() => leads.flatMap(lead => {
    if (lead.doNotCall) return [];
    const reminders = (lead.reminders || []).filter(reminder => reminder.status === 'pending')
      .map(reminder => ({...lead, followUpDate:reminder.scheduledAt, reminderLabel:reminder.label, reminderId:reminder.id}));
    if (reminders.length) return reminders;
    if (!lead.nextFollowUp) return [];
    const manualDate = new Date(`${lead.nextFollowUp}T10:00:00`);
    return Number.isNaN(manualDate.getTime()) ? [] : [{...lead, followUpDate:manualDate.toISOString(), reminderLabel:'Scheduled follow-up'}];
  }).sort((a,b)=>a.followUpDate.localeCompare(b.followUpDate)), [leads]);

  const blankForm = () => ({name:'',phone:'',source:'Manual entry',project:projects[0]?.name || '',budget:'',status:'New',nextFollowUp:'',notes:'',photoUri:'',propertyInterest:'',preferredLocation:'',purchaseTimeline:'',preferredCallTime:'',consentStatus:'Unknown',doNotCall:false,callOutcome:'',callNotes:''});
  const openNew = () => { setEditing(null); setForm(blankForm()); setModal(true); };
  const openEdit = (lead) => { setEditing(lead.id); setForm({...blankForm(),...lead,callOutcome:'',callNotes:''}); setModal(true); };
  const requestBrowserNotifications = async () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !('Notification' in window)) {
      Alert.alert('Browser notifications unavailable', 'Follow-up tasks will still appear in the app.');
      return;
    }
    if (window.Notification.permission === 'default') {
      const permission = await window.Notification.requestPermission();
      if (permission !== 'granted') Alert.alert('Notifications not enabled', 'Follow-up tasks will still appear in the app.');
    } else if (window.Notification.permission === 'denied') {
      Alert.alert('Notifications blocked', 'Allow notifications in your browser settings. Follow-up tasks remain available in the app.');
    }
  };
  const saveLead = () => {
    const phone = normalizeIndianPhone(form.phone);
    if (!phone) return Alert.alert('Check phone number', 'Enter a valid 10-digit Indian mobile number.');
    const existing = leads.find(lead => lead.id === editing);
    const now = new Date();
    const outcome = form.callOutcome;
    const callHistory = [...(existing?.callHistory || [])];
    if (outcome) callHistory.push({ outcome, notes:form.callNotes.trim(), occurredAt:now.toISOString() });
    const doNotCall = form.doNotCall || form.consentStatus === 'Do not call' || outcome === 'Do not call';
    const consentStatus = doNotCall ? 'Do not call' : form.consentStatus;
    const callState = updateCallReminders({
      outcome,
      reminders:existing?.reminders || [],
      cadenceStartedAt:existing?.cadenceStartedAt || '',
      doNotCall,
      now,
      idPrefix:editing || `lead-${Date.now()}`
    });
    if (callState.started) requestBrowserNotifications().catch(error => Alert.alert('Notification setup failed', error.message || 'Could not request notification permission.'));
    const { callOutcome, callNotes, ...leadFields } = form;
    const savedLead = {
      ...leadFields,
      id:editing || `L-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
      ownerId:existing?.ownerId || authUser.id,
      name:form.name.trim(),
      phone,
      consentStatus,
      doNotCall,
      callHistory,
      cadenceStartedAt:callState.cadenceStartedAt,
      reminders:callState.reminders,
      nextFollowUp:doNotCall || callState.reminders.length ? '' : form.nextFollowUp
    };
    if (editing) setLeads(old=>old.map(l=>l.id===editing ? savedLead : l));
    else setLeads(old=>[savedLead, ...old]);
    setModal(false);
  };
  const deleteLead = (id) => Alert.alert('Delete lead?', 'This lead will be removed from this device.', [{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>setLeads(old=>old.filter(l=>l.id!==id))}]);
  const updateStatus = (lead, status) => setLeads(old=>old.map(l=>l.id===lead.id?{...l,status}:l));
  const openFeedbackForm = () => {
    setFeedbackForm({leadId:'',customerName:'',phone:'',project:'',rating:5,message:'',testimonialPermission:false});
    setFeedbackModal(true);
  };
  const saveFeedback = () => {
    const enteredPhone = normalizeIndianPhone(feedbackForm.phone);
    const linkedLead = leads.find(lead=>lead.id===feedbackForm.leadId) || (enteredPhone && leads.find(lead=>normalizeIndianPhone(lead.phone)===enteredPhone));
    const customerName = feedbackForm.customerName.trim() || linkedLead?.name || '';
    const phone = enteredPhone || linkedLead?.phone || feedbackForm.phone.trim();
    if (!customerName && !phone) return Alert.alert('Customer required', 'Select a customer or enter their name or phone number.');
    if (!feedbackForm.message.trim()) return Alert.alert('Feedback required', 'Enter the customer feedback before saving.');
    const projectName = feedbackForm.project.trim() || linkedLead?.project || '';
    const linkedProject = projects.find(project=>project.name===projectName);
    setFeedback(old=>[{
      ...feedbackForm,
      id:`F-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
      leadId:linkedLead?.id || '',
      customerName,
      phone,
      project:projectName,
      projectId:linkedProject?.id || '',
      message:feedbackForm.message.trim(),
      recordedAt:new Date().toISOString()
    },...old]);
    setFeedbackModal(false);
  };
  const importAnjaniProject = () => {
    const alreadyImported = projects.some(project => project.id === anjaniSrikaramImport.id || project.websiteUrl === anjaniSrikaramImport.websiteUrl);
    if (alreadyImported) {
      Alert.alert('Project already imported', 'Anjani Srikaram is already in your project list.');
      return;
    }
    const project = {
      ...applyProjectApprovalDefaults(anjaniSrikaramImport),
      importedAt:new Date().toISOString(),
      plots:anjaniSrikaramImport.plots.map(plot=>({...plot,projectId:anjaniSrikaramImport.id}))
    };
    setProjects(old=>[project,...old]);
    setSelectedProjectId(project.id);
    setPlotSearch('');
    setPlotDisplayLimit(100);
  };
  const openExternalLink = async url => {
    try {
      await Linking.openURL(url);
    } catch (error) {
      Alert.alert('Could not open link', error.message || 'The source link could not be opened.');
    }
  };
  const openNewProject = () => {
    setSelectedProjectId('');
    setProjectOriginalMedia([]);
    setNewProjectMedia([]);
    setProjectDraft({id:'',name:'',location:'',type:'Residential Plots',customerCategory:'Plots',status:'Active',approvalStatus:'',approvalAuthority:'',approvalNote:'',nearbyDevelopments:'',facilities:'',description:'',socialLinks:[],coverMedia:null,media:[],plots:[]});
    setProjectModal(true);
  };
  const openProjectEditor = project => {
    setProjectOriginalMedia([project.coverMedia, ...(project.media || [])].filter(Boolean));
    setNewProjectMedia([]);
    const inferredCategory=project.customerCategory || (/\bforming\s+land\b|\bpadi\b|agricultural\s+land/i.test(project.type || '')?'Forming land':/\bplots?\b/i.test(project.type || '')?'Plots':'');
    setProjectDraft({...project,customerCategory:inferredCategory,approvalStatus:project.approvalStatus || '',approvalAuthority:project.approvalAuthority || '',approvalNote:project.approvalNote || '',socialLinks:[...(project.socialLinks || [])],media:[...(project.media || [])],plots:[...(project.plots || [])]});
    setProjectModal(true);
  };
  const addProjectSocialLink = () => setProjectDraft(old => ({...old,socialLinks:[...(old.socialLinks || []),{platform:'',url:''}]}));
  const updateProjectSocialLink = (index, key, value) => setProjectDraft(old => ({
    ...old,
    socialLinks:(old.socialLinks || []).map((link,linkIndex)=>linkIndex===index?{...link,[key]:value}:link)
  }));
  const removeProjectSocialLink = index => setProjectDraft(old => ({
    ...old,
    socialLinks:(old.socialLinks || []).filter((link,linkIndex)=>linkIndex!==index)
  }));
  const closeProjectEditor = async () => {
    setProjectModal(false);
    if (newProjectMedia.length) {
      try {
        await Promise.all(newProjectMedia.map(deleteProjectMedia));
      } catch (error) {
        Alert.alert('Media cleanup failed', error.message || 'Some unsaved project media could not be removed.');
      }
    }
    setNewProjectMedia([]);
  };
  const chooseProjectMedia = async (kind, target) => {
    try {
      const ImagePicker = require('expo-image-picker');
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('Permission required', 'Allow photo-library access to add project photos or videos.');
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: kind === 'video' ? ['videos'] : ['images'],
        quality: kind === 'image' ? 0.85 : 1,
        allowsEditing: false
      });
      if (result.canceled || !result.assets?.[0]) return;
      const reference = await saveProjectMedia(result.assets[0], kind);
      setNewProjectMedia(old => [...old, reference]);
      setProjectDraft(old => target === 'cover'
        ? {...old,coverMedia:reference}
        : {...old,media:[...(old.media || []),reference]});
    } catch (error) {
      Alert.alert('Project upload failed', error.message || 'Could not save this project media on the device.');
    }
  };
  const saveProject = async () => {
    if (!projectDraft?.name.trim()) {
      Alert.alert('Project name required', 'Enter a name before saving this project.');
      return;
    }
    const savedProject = {
      ...projectDraft,
      id:projectDraft.id || `P-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
      name:projectDraft.name.trim(),
      location:projectDraft.location.trim(),
      type:String(projectDraft.type || '').trim(),
      customerCategory:String(projectDraft.customerCategory || '').trim(),
      approvalStatus:String(projectDraft.approvalStatus || '').trim(),
      approvalAuthority:String(projectDraft.approvalAuthority || '').trim(),
      approvalNote:String(projectDraft.approvalNote || '').trim(),
      socialLinks:(projectDraft.socialLinks || [])
        .map(link=>({platform:String(link.platform || '').trim(),url:String(link.url || '').trim()}))
        .filter(link=>link.url),
      nearbyDevelopments:projectDraft.nearbyDevelopments.trim(),
      facilities:projectDraft.facilities.trim(),
      description:projectDraft.description.trim(),
      plots:projectDraft.plots || [],
      media:projectDraft.media || []
    };
    const retainedIds = new Set([savedProject.coverMedia, ...savedProject.media].filter(Boolean).map(reference => reference.id));
    const removedMedia = [...projectOriginalMedia, ...newProjectMedia].filter(reference => !retainedIds.has(reference.id));
    setProjects(old => projectDraft.id
      ? old.map(project => project.id === projectDraft.id ? savedProject : project)
      : [savedProject, ...old]);
    setProjectModal(false);
    setSelectedProjectId(savedProject.id);
    setNewProjectMedia([]);
    if (removedMedia.length) {
      try {
        await Promise.all(removedMedia.map(deleteProjectMedia));
      } catch (error) {
        Alert.alert('Project saved with cleanup warning', error.message || 'Some removed media could not be deleted from local storage.');
      }
    }
  };
  const confirmProjectAction = (title, message, onConfirm) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`${title}\n\n${message}`)) onConfirm();
      return;
    }
    Alert.alert(title, message, [
      {text:'Cancel',style:'cancel'},
      {text:'Delete',style:'destructive',onPress:onConfirm}
    ]);
  };
  const deleteProject = project => confirmProjectAction('Delete project?', `Delete ${project.name}, its plot records, and uploaded media from this device?`, async()=>{
      setProjects(old => old.filter(item => item.id !== project.id));
      setSelectedProjectId('');
      try {
        await Promise.all([project.coverMedia, ...(project.media || [])].filter(Boolean).map(deleteProjectMedia));
      } catch (error) {
        Alert.alert('Project deleted with cleanup warning', error.message || 'Some project media could not be deleted from local storage.');
      }
    });
  const importPlotDocument = async project => {
    setPlotImportBusy(true);
    try {
      const DocumentPicker = require('expo-document-picker');
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf','text/csv','text/tab-separated-values','text/plain','application/json'],
        copyToCacheDirectory: true,
        multiple: false
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const extension = String(asset.name || '').split('.').pop().toLowerCase();
      let plots;
      if (extension === 'pdf') {
        if (Platform.OS !== 'web') {
          throw new Error('PDF extraction is currently available in the browser. Export this file as CSV to import it in the mobile app.');
        }
        const bytes = asset.file?.arrayBuffer
          ? new Uint8Array(await asset.file.arrayBuffer())
          : new Uint8Array(await (await fetch(asset.uri)).arrayBuffer());
        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
        await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
        const document = await pdfjs.getDocument({data:bytes}).promise;
        try {
          const pages = [];
          for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
            const page = await document.getPage(pageNumber);
            const content = await page.getTextContent();
            pages.push(content.items.filter(item=>item.str?.trim()).map(item=>({
              str:item.str,
              x:item.transform?.[4] || 0,
              y:item.transform?.[5] || 0
            })));
          }
          plots = parsePlotPdfPages(pages);
        } finally {
          await document.destroy();
        }
      } else {
        const text = asset.file?.text
          ? await asset.file.text()
          : await (new (require('expo-file-system').File)(asset.uri)).text();
        plots = extension === 'json' ? parsePlotJsonText(text) : parsePlotDelimitedText(text);
      }
      setPlotImportProjectId(project.id);
      setPlotImportRows(plots);
      setPlotImportFileName(asset.name || 'Plot document');
      setPlotImportModal(true);
    } catch (error) {
      Alert.alert('Plot document import failed', error.message || 'Could not read the selected plot document.');
    } finally {
      setPlotImportBusy(false);
    }
  };
  const confirmPlotDocumentImport = () => {
    const project = projects.find(item=>item.id===plotImportProjectId);
    if (!project) {
      Alert.alert('Project unavailable', 'Return to the project list and open the project again.');
      return;
    }
    const existingPlots = project.plots || [];
    const seen = new Set();
    const uniqueRows = plotImportRows.filter(plot=>{
      const key = `${String(plot.plotNumber).trim().toLowerCase()}|${String(plot.phase || '').trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    let added = 0;
    let updated = 0;
    const nextPlots = [...existingPlots];
    uniqueRows.forEach(plot=>{
      const number = String(plot.plotNumber).replace(/\s*\|+\s*$/, '').trim().toLowerCase();
      const phase = String(plot.phase || '').trim().toLowerCase();
      const existingIndex = nextPlots.findIndex(item=>
        String(item.plotNumber).replace(/\s*\|+\s*$/, '').trim().toLowerCase() === number
        && (!phase || !String(item.phase || '').trim() || String(item.phase).trim().toLowerCase() === phase)
      );
      const statusColor = plot.status === 'Available' ? sourcePlotStatusColors.Available
        : plot.status === 'Reserved' ? sourcePlotStatusColors.Booked
        : plot.status === 'Sold' ? sourcePlotStatusColors.Registered
        : '';
      const importedPlot = {
        ...plot,
        ...(existingIndex >= 0 ? nextPlots[existingIndex] : {}),
        ...plot,
        id:existingIndex >= 0 ? nextPlots[existingIndex].id : `document-plot-${Date.now()}-${added}`,
        projectId:project.id,
        statusColor,
        importedFromDocument:plotImportFileName,
        importedAt:new Date().toISOString()
      };
      if (existingIndex >= 0) {
        nextPlots[existingIndex] = importedPlot;
        updated += 1;
      } else {
        nextPlots.push(importedPlot);
        added += 1;
      }
    });
    const availableCount = nextPlots.filter(plot=>plot.sourceShapeId
      ? classifySourcePlotStatus(plot.statusColor) === 'Available'
      : plot.status === 'Available').length;
    setProjects(old=>old.map(item=>item.id===project.id?{
      ...item,
      plots:nextPlots,
      plotDocumentImport:{fileName:plotImportFileName,importedAt:new Date().toISOString()}
    }:item));
    setPlotImportModal(false);
    setPlotImportRows([]);
    setPlotImportFileName('');
    Alert.alert('Plot document imported', `${added} added, ${updated} updated, ${plotImportRows.length-uniqueRows.length} duplicate rows skipped. ${availableCount} plots are currently marked available.`);
  };
  const openPlotEditor = (project, plot = null) => {
    setEditingPlotId(plot?.id || '');
    setPlotDraft(plot
      ? {...plot,projectId:project.id,facing:formatPlotFacing(plot.facing),areaSqFt:String(plot.areaSqFt ?? ''),price:plot.price == null ? '' : String(plot.price)}
      : {projectId:project.id,plotNumber:'',phase:'',dimensions:'',areaSqFt:'',facing:'',isCorner:false,price:'',status:'Available'});
    setPlotModal(true);
  };
  const savePlot = () => {
    const project = projects.find(item => item.id === plotDraft?.projectId);
    if (!project) {
      Alert.alert('Project unavailable', 'Return to the project list and open the project again.');
      return;
    }
    const error = validatePlot(plotDraft, project.plots || [], editingPlotId, project.mapRecordCount ? sourcePlotStatuses : plotStatuses);
    if (error) {
      Alert.alert('Check plot details', error);
      return;
    }
    const measurements = calculatePlotMeasurements(plotDraft);
    const savedPlot = {
      ...plotDraft,
      id:editingPlotId || `plot-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
      plotNumber:plotDraft.plotNumber.trim(),
      statusColor:plotDraft.sourceShapeId ? plotDraft.statusColor : project.mapRecordCount ? sourcePlotStatusColors[plotDraft.status] : plotDraft.statusColor,
      areaSqFt:String(plotDraft.areaSqFt ?? '').trim() === '' ? measurements?.areaSqFt ?? null : Number(plotDraft.areaSqFt),
      price:plotDraft.price === '' ? '' : Number(plotDraft.price)
    };
    setProjects(old => old.map(item => item.id === project.id
      ? {...item,plots:editingPlotId
        ? (item.plots || []).map(plot => plot.id === editingPlotId ? savedPlot : plot)
        : [...(item.plots || []), savedPlot]}
      : item));
    setPlotModal(false);
  };
  const deletePlot = (project, plot) => confirmProjectAction('Delete plot?', `Remove plot ${plot.plotNumber} from ${project.name}?`, ()=>setProjects(old=>old.map(item=>item.id===project.id?{...item,plots:(item.plots||[]).filter(entry=>entry.id!==plot.id)}:item)));
  const deleteFeedback = id => Alert.alert('Delete feedback?', 'This feedback entry will be removed from this device.', [{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>setFeedback(old=>old.filter(item=>item.id!==id))}]);
  const importPhoneContact = async () => {
    if (Platform.OS === 'web') {
      Alert.alert('Mobile import', 'Open this app in Expo Go on Android or iPhone to import phone contacts.');
      return;
    }
    try {
      const Contacts = require('expo-contacts');
      const { status } = await Contacts.requestPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission required', 'Allow contact access to import a customer.');
        return;
      }
      const contact = await Contacts.presentContactPickerAsync();
      if (!contact) return;
      const phone = contact.phoneNumbers?.[0]?.number?.replace(/[^\d+]/g, '') || '';
      setEditing(null);
      setForm({
        ...blankForm(),
        name: contact.name?.trim() || '',
        phone,
        source: 'Phone contacts',
      });
      setModal(true);
    } catch (error) {
      Alert.alert('Contact import failed', 'Could not open the phone contact picker.');
    }
  };
  const attachCustomerPhoto = async () => {
    const ImagePicker = require('expo-image-picker');
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission required', 'Allow photo-library access to attach a customer sheet or document.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsEditing: false
    });
    if (!result.canceled && result.assets?.[0]?.uri) {
      setForm(old => ({...old, photoUri: result.assets[0].uri}));
    }
  };
  const importNumbersFromPhoto = async () => {
    if (Platform.OS !== 'web') {
      Alert.alert('Open in a browser', 'Photo OCR is currently supported in the web app. You can still add a lead manually on mobile.');
      return;
    }
    const ImagePicker = require('expo-image-picker');
    const result = await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],quality:1});
    if (result.canceled || !result.assets?.[0]) return;
    setOcrImageUri(result.assets[0].uri);
    setOcrBusy(true);
    setOcrProgress(0);
    setOcrModal(true);
    let worker;
    try {
      const Tesseract = require('tesseract.js');
      worker = await Tesseract.createWorker('eng', 1, {logger:message => {
        if (typeof message.progress === 'number') setOcrProgress(Math.round(message.progress * 100));
      }});
      await worker.setParameters({tessedit_pageseg_mode:'11',tessedit_char_whitelist:'0123456789+ '});
      const asset = result.assets[0];
      const { data } = await worker.recognize(asset.file || asset.uri);
      const numbers = extractIndianPhoneNumbers(data.text);
      if (!numbers.length) {
        Alert.alert('No numbers found', 'Try a clearer image or add the customer manually.');
        return;
      }
      setOcrRows(numbers.map((phone,index)=>({id:`ocr-${index}`,phone,name:''})));
    } catch (error) {
      Alert.alert('Photo scan failed', error.message || 'Could not read numbers from this image.');
    } finally {
      if (worker) await worker.terminate();
      setOcrBusy(false);
    }
  };
  const confirmOcrImport = () => {
    const seen = new Set(leads.map(lead=>normalizeIndianPhone(lead.phone)).filter(Boolean));
    const accepted = [];
    ocrRows.forEach(row => {
      const phone = normalizeIndianPhone(row.phone);
      if (phone && !seen.has(phone)) {
        seen.add(phone);
        accepted.push({...blankForm(),id:`L-${Date.now()}-${accepted.length}`,name:row.name.trim(),phone,source:'Photo import'});
      }
    });
    if (!accepted.length) {
      Alert.alert('Nothing to import', 'Every number is invalid or already exists in your leads.');
      return;
    }
    setLeads(old => {
      const existingPhones = new Set(old.map(lead=>normalizeIndianPhone(lead.phone)).filter(Boolean));
      const unique = accepted.filter(lead => {
        const duplicate = existingPhones.has(lead.phone);
        existingPhones.add(lead.phone);
        return !duplicate;
      });
      return [...unique,...old];
    });
    setOcrModal(false);
    setOcrRows([]);
    Alert.alert('Contacts imported', `${accepted.length} contact${accepted.length===1?'':'s'} added. Names and interests can be completed after your calls.`);
  };
  const callCustomer = async (phone, doNotCall) => {
    if (doNotCall) {
      Alert.alert('Do not call', 'Calling is disabled for this customer.');
      return;
    }
    const normalized = normalizeIndianPhone(phone);
    if (!normalized) {
      Alert.alert('Invalid number', 'Add a valid Indian mobile number before calling.');
      return;
    }
    try {
      await Linking.openURL(`tel:${normalized}`);
    } catch (error) {
      Alert.alert('Could not open phone app', 'Use Copy number and place the call manually.');
    }
  };
  const copyPhone = async phone => {
    const normalized = normalizeIndianPhone(phone);
    if (!normalized) return Alert.alert('Invalid number', 'Add a valid Indian mobile number first.');
    try {
      if (Platform.OS === 'web' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(normalized);
        Alert.alert('Copied', 'Phone number copied to clipboard.');
      } else {
        Alert.alert('Phone number', normalized);
      }
    } catch (error) {
      Alert.alert('Copy failed', `Phone number: ${normalized}`);
    }
  };

  const Header = ({subtitle}) => <View style={styles.header}><View><Text style={styles.brand}>AP <Text style={{color:GOLD}}>REALTY</Text></Text><Text style={styles.subBrand}>{subtitle || 'CUSTOMER RELATIONSHIP MANAGEMENT'}</Text></View><Image accessibilityLabel="AP REALTY profile image" source={PROFILE_IMAGE} resizeMode="cover" style={{width:50,height:50,borderRadius:14,borderWidth:1,borderColor:'#59492B',backgroundColor:'#fff'}}/></View>;
  const Stat = ({label,value,icon}) => <View style={styles.stat}><View style={styles.statTop}><Ionicons name={icon} color={GOLD} size={17}/><Text style={styles.statLabel}>{label}</Text></View><Text style={styles.statValue}>{value}</Text></View>;
  const LeadCard = ({item}) => {
    const name = item.name?.trim() || 'Unknown customer';
    const nextTask = (item.reminders || []).find(reminder => reminder.status === 'pending');
    return <TouchableOpacity style={styles.leadCard} onPress={()=>openEdit(item)} activeOpacity={0.85}><View style={styles.leadTop}><View style={styles.initial}><Text style={styles.initialText}>{name.slice(0,1).toUpperCase()}</Text></View><View style={{flex:1}}><Text style={styles.leadName}>{name}</Text><Text style={styles.leadPhone}>{item.phone} · {item.source}</Text></View><View style={[styles.statusDot,{backgroundColor:item.doNotCall?'#D36B6B':item.status==='Booked'?'#63B982':item.status==='Lost'?'#D36B6B':GOLD}]}/></View><View style={styles.leadMeta}><Text style={styles.metaText}>{item.project || 'Project not selected'}</Text><Text style={styles.metaText}>{item.budget || 'Budget not set'}</Text></View><View style={styles.leadBottom}><Text style={styles.followText}><Ionicons name="calendar-outline" size={12} color={GOLD}/> {item.doNotCall?'Do not call':nextTask?.label || item.nextFollowUp || 'No follow-up date'}</Text><Text style={styles.statusText}>{item.status}</Text></View></TouchableOpacity>;
  };

  const Home = () => <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
    <Header subtitle="OWNER DASHBOARD"/>
    <ImageBackground accessibilityLabel="AP REALTY cover photo" source={COVER_IMAGE} resizeMode="cover" style={{width:'100%',maxWidth:900,height:coverHeight,alignSelf:'center',borderRadius:18,overflow:'hidden',borderWidth:1,borderColor:'#59492B',marginBottom:18,backgroundColor:PANEL}} imageStyle={{borderRadius:18}}/>
    <Text style={styles.greeting}>Good morning</Text>
    <Text style={styles.pageTitle}>Grow your customer pipeline</Text>
    <View style={styles.statsGrid}><Stat label="CUSTOMERS" value={counts.total} icon="people-outline"/><Stat label="NEW LEADS" value={counts.new} icon="sparkles-outline"/><Stat label="SITE VISITS" value={counts.visits} icon="location-outline"/><Stat label="BOOKINGS" value={counts.booked} icon="trophy-outline"/></View>
    <Text style={styles.sectionTitle}>Workspace</Text>
    <View style={styles.homeActions}>{[
      {title:'Projects',count:projects.length,icon:'business-outline',subtitle:'View properties',tab:'Projects'},
      {title:'Customers',count:leads.length,icon:'people-outline',subtitle:'Manage leads',tab:'Customers'},
      ...(authUser.role==='admin'?[{title:'Feedback',count:feedback.length,icon:'chatbox-ellipses-outline',subtitle:'Hear customers',tab:'Feedback'}]:[])
    ].map(item=><TouchableOpacity key={item.title} accessibilityRole="button" onPress={()=>setTab(item.tab)} style={styles.homeActionCard}><Ionicons name={item.icon} color={GOLD} size={23}/><Text style={styles.homeActionTitle}>{item.title}</Text><Text style={styles.homeActionCount}>{item.count}</Text><Text style={styles.homeActionSubtitle}>{item.subtitle}</Text></TouchableOpacity>)}</View>
    <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Upcoming follow-ups</Text><TouchableOpacity onPress={()=>setTab('Follow-ups')}><Text style={styles.link}>View schedule</Text></TouchableOpacity></View>
    {followUps.length===0?<Text style={styles.empty}>No calls scheduled. Import a photo or add a customer to get started.</Text>:followUps.slice(0,3).map(l=><TouchableOpacity key={`${l.id}-${l.reminderId || l.followUpDate}`} style={styles.followRow} onPress={()=>openEdit(l)}><View style={styles.dateBox}><Text style={styles.dateDay}>{new Date(l.followUpDate).getDate()}</Text><Text style={styles.dateMonth}>{new Date(l.followUpDate).toLocaleDateString([], {month:'short'})}</Text></View><View style={{flex:1}}><Text style={styles.leadName}>{l.name || 'Unknown customer'}</Text><Text style={styles.leadPhone}>{l.reminderLabel || l.project || 'No project selected'}</Text></View><Ionicons name="chevron-forward" color={MUTED} size={18}/></TouchableOpacity>)}
    <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Recent customers</Text><TouchableOpacity onPress={()=>setTab('Customers')}><Text style={styles.link}>View all</Text></TouchableOpacity></View>
    {leads.slice(0,3).map(l=><LeadCard key={l.id} item={l}/>)}
  </ScrollView>;

  const Leads = () => <View style={styles.page}><Header subtitle="CUSTOMER MANAGEMENT"/><View style={styles.titleRow}><View><Text style={styles.pageTitle}>Customers</Text><Text style={styles.muted}>{leads.length} shared CRM records</Text></View><View style={{flexDirection:'row',gap:8}}><TouchableOpacity accessibilityLabel="Import numbers from photo" style={[styles.addCircle,{width:45,backgroundColor:'#302716'}]} onPress={importNumbersFromPhoto}><Ionicons name="scan-outline" color={GOLD} size={21}/></TouchableOpacity>{Platform.OS!=='web'&&<TouchableOpacity accessibilityLabel="Import phone contact" style={[styles.addCircle,{width:45,backgroundColor:'#302716'}]} onPress={importPhoneContact}><Ionicons name="person-add" color={GOLD} size={21}/></TouchableOpacity>}<TouchableOpacity style={styles.addCircle} onPress={openNew}><Ionicons name="add" color="#090909" size={25}/></TouchableOpacity></View></View><TextInput value={search} onChangeText={setSearch} placeholder="Search name, phone or project" placeholderTextColor="#666" style={styles.search}/><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{maxHeight:44,marginBottom:12}}>{['All',...statuses].map(s=><Pill key={s} text={s} active={filter===s} onPress={()=>setFilter(s)}/>)}</ScrollView><FlatList data={visibleLeads} keyExtractor={x=>x.id} renderItem={({item})=><LeadCard item={item}/>} ListEmptyComponent={<Text style={styles.empty}>No matching customers. Add a customer or import a photo.</Text>} contentContainerStyle={{paddingBottom:100}}/></View>;

  const FollowUps = () => <ScrollView contentContainerStyle={styles.page}><Header subtitle="FOLLOW-UP CENTRE"/><Text style={styles.pageTitle}>Follow-up schedule</Text><Text style={styles.muted}>CRM reminders are shared with signed-in users. Browser notifications are best-effort while this tab remains open.</Text>{followUps.length===0?<Text style={styles.empty}>No follow-ups scheduled yet.</Text>:followUps.map(l=><TouchableOpacity key={`${l.id}-${l.reminderId || l.followUpDate}`} style={styles.followCard} onPress={()=>openEdit(l)}><View style={styles.followCardTop}><Text style={styles.leadName}>{l.name || 'Unknown customer'}</Text><Text style={styles.statusText}>{l.status}</Text></View><Text style={styles.leadPhone}>{l.phone}</Text><Text style={styles.followText}><Ionicons name="calendar" color={GOLD}/> {l.reminderLabel} · {getLocalDateTime(l.followUpDate)}</Text><Text style={styles.metaText}>{l.project || l.propertyInterest || l.notes || 'No interests recorded yet'}</Text></TouchableOpacity>)}</ScrollView>;

  const Projects = () => {
    const project = projects.find(item => item.id === selectedProjectId);
    if (project) {
      const plots = project.plots || [];
      const isImportedLayout = Boolean(project.mapRecordCount);
      const plotSummary = summarizePlots(plots);
      const includedPlots = getAvailableProjectPlots(project);
      const filteredPlots = includedPlots.filter(plot => {
        const query = plotSearch.trim().toLowerCase();
        const status = isImportedLayout ? classifySourcePlotStatus(plot.statusColor) : plot.status;
        const displayPlotNumber = plot.sourceShapeId ? String(plot.plotNumber).replace(/\s*\|+\s*$/, '').trim() : plot.plotNumber;
        const matchesSearch = !query || [displayPlotNumber,plot.phase,plot.facing,plot.status,plot.dimensions,status]
          .some(value=>String(value || '').toLowerCase().includes(query));
        const matchesStatus = status === 'Available';
        return matchesSearch && matchesStatus;
      });
      const visiblePlots = filteredPlots.slice(0,plotDisplayLimit);
      return <>
        <ScrollView contentContainerStyle={styles.page}>
        <Header subtitle="PROJECT DETAILS"/>
        <View style={styles.titleRow}>
          <TouchableOpacity style={styles.backButton} onPress={()=>{setSelectedProjectId('');setPlotSearch('');setPlotDisplayLimit(100);}}><Ionicons name="arrow-back" color={GOLD} size={18}/><Text style={styles.link}>All projects</Text></TouchableOpacity>
          <View style={{flexDirection:'row',gap:8}}>
            {authUser.role==='admin'&&<TouchableOpacity accessibilityLabel="Edit project details" style={[styles.addCircle,{backgroundColor:'#302716'}]} onPress={()=>openProjectEditor(project)}><Ionicons name="create-outline" color={GOLD} size={21}/></TouchableOpacity>}
            {authUser.role==='admin'&&<TouchableOpacity accessibilityLabel="Delete project" style={[styles.addCircle,{backgroundColor:'#351D1B'}]} onPress={()=>deleteProject(project)}><Ionicons name="trash-outline" color="#D77B70" size={20}/></TouchableOpacity>}
          </View>
        </View>
        <Text style={styles.pageTitle}>{project.name}</Text>
        <Text style={styles.muted}>{project.location || 'Location not set'} · {project.type || 'Project'} · {project.status || 'Active'}</Text>
        {(project.type || project.approvalStatus || project.approvalAuthority) && <View style={[styles.projectInfo,{backgroundColor:'#221D12',borderWidth:1,borderColor:'#5B4926'}]}>
          <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'flex-start',gap:12}}>
            <View style={{flex:1}}><Text style={styles.fieldLabel}>PROJECT TYPE</Text><Text style={styles.sectionTitle}>{project.type || 'Not specified'}</Text></View>
            <View style={{alignItems:'flex-end'}}><Text style={styles.fieldLabel}>APPROVAL STATUS</Text><View style={{backgroundColor:'#3A2D13',borderWidth:1,borderColor:'#8A6A27',borderRadius:8,paddingHorizontal:10,paddingVertical:6}}><Text style={{color:'#F4D27A',fontSize:12,fontWeight:'800'}}>{project.approvalStatus || 'Not specified'}</Text></View></View>
          </View>
          {!!project.approvalAuthority&&<Text style={[styles.projectInfoText,{marginTop:10}]}>{project.approvalAuthority}</Text>}
          {!!project.approvalNote&&<Text style={[styles.metaText,{marginTop:8,lineHeight:16}]}>{project.approvalNote}</Text>}
        </View>}
        {project.coverMedia&&mediaUris[project.coverMedia.id]
          ? <Image accessibilityLabel={`${project.name} cover`} source={{uri:mediaUris[project.coverMedia.id]}} resizeMode="cover" style={styles.projectCover}/>
          : <View style={[styles.projectCover,styles.projectCoverEmpty]}><Ionicons name="image-outline" size={32} color={GOLD}/><Text style={styles.metaText}>Add a cover photo by editing this project</Text></View>}
        {!!project.description&&<Text style={styles.projectDescription}>{project.description}</Text>}
        {!!project.nearbyDevelopments&&<View style={styles.projectInfo}><Text style={styles.fieldLabel}>NEARBY DEVELOPMENTS</Text><Text style={styles.projectInfoText}>{project.nearbyDevelopments}</Text></View>}
        {!!project.facilities&&<View style={styles.projectInfo}><Text style={styles.fieldLabel}>FACILITIES</Text><Text style={styles.projectInfoText}>{project.facilities}</Text></View>}
        {project.socialLinks?.some(link=>link.url)&&<View style={styles.projectInfo}>
          <Text style={styles.fieldLabel}>SOCIAL MEDIA POSTS</Text>
          {project.socialLinks.filter(link=>link.url).map((link,index)=><TouchableOpacity key={`${link.platform}-${link.url}-${index}`} accessibilityLabel={`Open ${link.platform || 'social media'} link`} onPress={()=>openExternalLink(link.url)} style={{flexDirection:'row',alignItems:'center',gap:8,paddingVertical:7}}>
            <Ionicons name="open-outline" color={GOLD} size={17}/>
            <View style={{flex:1}}><Text style={styles.leadName}>{link.platform || 'Social media'}</Text><Text style={styles.link}>{link.url}</Text></View>
          </TouchableOpacity>)}
        </View>}
        {project.mapImageUrl&&<View style={styles.projectInfo}>
          <Text style={styles.fieldLabel}>LAYOUT MAP</Text>
          <Text style={styles.projectInfoText}>{project.mapRecordCount || plots.length} map plots imported; the source website states {project.websiteStatedTotalPlots || 'an unspecified number'} plots.</Text>
          <Btn title="View layout map only" outline icon="map-outline" onPress={()=>setMapViewerVisible(true)}/>
          <TouchableOpacity onPress={()=>openExternalLink(project.mapImageUrl)} style={{alignSelf:'center',padding:10}}><Text style={styles.link}>Open original map image</Text></TouchableOpacity>
        </View>}
        <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Photos & videos</Text><Text style={styles.metaText}>{project.media?.length || 0} items</Text></View>
        {project.media?.length
          ? <View style={styles.projectGallery}>{project.media.map(reference=>{
            const uri=mediaUris[reference.id];
            if (!uri) return null;
            return <View key={reference.id} style={styles.projectMediaCard}>
              {reference.kind==='video'
                ? <ProjectVideo uri={uri} style={styles.projectMedia}/>
                : <Image accessibilityLabel={reference.name} source={{uri}} resizeMode="cover" style={styles.projectMedia}/>}
              <Text numberOfLines={1} style={styles.metaText}>{reference.name}</Text>
            </View>;
          })}</View>
          : <Text style={styles.projectInfoText}>No gallery media yet. Edit the project to add photos or videos.</Text>}
        <View style={styles.sectionHead}>
          <View style={{flex:1}}><Text style={styles.sectionTitle}>Plot inventory</Text><Text style={styles.metaText}>{includedPlots.length} available plots shown · {plotSummary.total} total records</Text></View>
          {authUser.role==='admin'&&<View style={{flexDirection:'row',gap:8}}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Upload plot list document" disabled={plotImportBusy} onPress={()=>importPlotDocument(project)} style={[styles.addCircle,{width:48,backgroundColor:'#302716',opacity:plotImportBusy?0.55:1}]}><Ionicons name="document-attach-outline" color={GOLD} size={20}/></TouchableOpacity>
            <TouchableOpacity accessibilityLabel="Add plot" style={styles.addCircle} onPress={()=>openPlotEditor(project)}><Ionicons name="add" color="#090909" size={25}/></TouchableOpacity>
          </View>}
        </View>
        <Text style={[styles.metaText,{marginBottom:12}]}>Upload a PDF, CSV, TSV, text, or JSON plot list. Only plots explicitly marked Available appear in this inventory; other records stay hidden.</Text>
        <Text style={[styles.metaText,{marginBottom:12}]}>Calculated from average(E, W) × average(N, S). Conversions: 9 sq ft = 1 sq yd · 1,089 sq ft = 1 gunta · 72 sq ft = 1 ankanam. Irregular plots are estimates.</Text>
        {isImportedLayout
          ? <><View style={styles.plotStats}><View style={styles.plotStat}><Text style={styles.plotStatValue}>{includedPlots.length}</Text><View style={{flexDirection:'row',alignItems:'center',gap:6}}><View style={{width:11,height:11,borderRadius:2,backgroundColor:sourcePlotStatusColors.Available}}/><Text style={styles.metaText}>Available</Text></View></View></View><Text style={styles.metaText}>Only green-fill Available plots are shown. Other source records remain saved and hidden; status is determined by map fill color.</Text></>
          : <View style={styles.plotStats}>
            {[['Available',plotSummary.available],['Reserved',plotSummary.reserved],['Sold',plotSummary.sold],['Corner',plotSummary.corners]].map(([label,count])=><View key={label} style={styles.plotStat}><Text style={styles.plotStatValue}>{count}</Text><Text style={styles.metaText}>{label}</Text></View>)}
          </View>}
        {!isImportedLayout&&Object.keys(plotSummary.byFacing).length>0&&<View style={styles.projectInfo}><Text style={styles.fieldLabel}>PLOTS BY FACING</Text><Text style={styles.projectInfoText}>{Object.entries(plotSummary.byFacing).map(([facing,count])=>`${facing}: ${count}`).join(' · ')}</Text></View>}
        {!isImportedLayout&&Object.keys(plotSummary.byPhase).length>0&&<View style={styles.projectInfo}><Text style={styles.fieldLabel}>PLOTS BY PHASE</Text><Text style={styles.projectInfoText}>{Object.entries(plotSummary.byPhase).map(([phase,count])=>`${phase}: ${count}`).join(' · ')}</Text></View>}
        {!isImportedLayout&&Object.keys(plotSummary.byColor).length>0&&<View style={styles.projectInfo}><Text style={styles.fieldLabel}>SOURCE MAP COLORS</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:12,marginTop:6}}>{Object.entries(plotSummary.byColor).map(([color,count])=><View key={color} style={{flexDirection:'row',alignItems:'center',gap:6}}><View style={{width:14,height:14,borderRadius:3,backgroundColor:color,borderWidth:1,borderColor:'#777'}}/><Text style={styles.projectInfoText}>{color}: {count}</Text></View>)}</View></View>}
        <TextInput value={plotSearch} onChangeText={value=>{setPlotSearch(value);setPlotDisplayLimit(100);}} placeholder="Search available plot number, phase or facing" placeholderTextColor="#666" style={styles.search}/>
        {plots.length===0
          ? <Text style={styles.empty}>No plots recorded yet. Add plots to see inventory totals.</Text>
          : filteredPlots.length===0?<Text style={styles.empty}>{includedPlots.length===0?'No plots are currently marked available.':'No available plots match that search.'}</Text>:visiblePlots.map(plot=>{
            const price = getProjectPlotPrice(plot, project);
            const displayPrice = price?.source === 'phase' ? `₹${(price.amount / 100000).toFixed(2)} L` : price ? money(price.amount) : '';
            return <View key={plot.id} style={styles.plotCard}>
            <TouchableOpacity style={{flex:1}} onPress={authUser.role==='admin'?()=>openPlotEditor(project,plot):undefined} activeOpacity={authUser.role==='admin'?0.8:1}>
              <View style={{flexDirection:'row',alignItems:'center',gap:7}}>{plot.statusColor&&<View style={{width:13,height:13,borderRadius:3,backgroundColor:plot.statusColor,borderWidth:1,borderColor:'#777'}}/>}<Text style={styles.leadName}>Plot {plot.sourceShapeId?String(plot.plotNumber).replace(/\s*\|+\s*$/, '').trim():plot.plotNumber} · {formatPlotFacing(plot.facing)?`${formatPlotFacing(plot.facing)}-facing`:'Facing not set'}</Text></View>
              <Text style={styles.leadPhone}>{isImportedLayout?classifySourcePlotStatus(plot.statusColor):plot.status} · {plot.phase||'Phase not set'}{plot.dimensions?` · ${plot.dimensions}`:''}{plot.isCorner?' · Corner':''}</Text>
              <Text style={styles.metaText}>{formatPlotMeasurements(plot)}</Text>
              {(plot.needsReview||plot.phaseNeedsReview)&&<Text style={[styles.metaText,{color:'#E8B96C'}]}>Needs review{plot.reviewReasons?.length?`: ${plot.reviewReasons.join(', ')}`:''}</Text>}
              {price
                ? <Animated.View accessibilityLabel={`${plot.phase || 'Plot'} price ${money(price.amount)} per plot`} style={{alignSelf:'flex-start',marginTop:6,backgroundColor:'#F3D889',borderColor:'#FFE9A8',borderWidth:1,borderRadius:9,paddingHorizontal:10,paddingVertical:6,opacity:pricePulse.interpolate({inputRange:[0,1],outputRange:[0.78,1]}),transform:[{scale:pricePulse.interpolate({inputRange:[0,1],outputRange:[0.98,1.02]})}]}}>
                    <Text style={{color:'#241A04',fontSize:12,fontWeight:'900'}}>{price.source==='phase'?`${plot.phase} · `:'Plot price · '}{displayPrice} / plot</Text>
                  </Animated.View>
                : <Text style={[styles.metaText,{marginTop:6,color:MUTED,fontWeight:'700'}]}>Price: Not set</Text>}
            </TouchableOpacity>
            {authUser.role==='admin'&&<TouchableOpacity accessibilityLabel={`Delete plot ${plot.plotNumber}`} onPress={()=>deletePlot(project,plot)} style={{padding:8}}><Ionicons name="trash-outline" size={18} color="#D77B70"/></TouchableOpacity>}
          </View>;
          })}
        {filteredPlots.length>visiblePlots.length&&<Btn title={`Show next ${Math.min(100,filteredPlots.length-visiblePlots.length)} plots (${filteredPlots.length-visiblePlots.length} remaining)`} outline onPress={()=>setPlotDisplayLimit(limit=>limit+100)}/>}
        <Text style={styles.localNotice}>Project details, plots, and media are stored only on this device.</Text>
        </ScrollView>
        {project.mapImageUrl&&<Modal visible={mapViewerVisible} animationType="slide" transparent={false} onRequestClose={()=>setMapViewerVisible(false)}>
          <SafeAreaView style={{flex:1,backgroundColor:BG}}>
            <View style={[styles.modalHead,{paddingHorizontal:18,paddingTop:14,marginBottom:8}]}>
              <Text style={styles.modalTitle}>{project.name} layout map</Text>
              <TouchableOpacity accessibilityLabel="Close map only view" onPress={()=>setMapViewerVisible(false)}><Ionicons name="close" size={25} color="#fff"/></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{alignItems:'center',paddingBottom:20}}>
              <Image accessibilityLabel="Layout map only" source={{uri:project.mapImageUrl}} resizeMode="contain" style={{width:viewportWidth,height:viewportWidth*4732/2827}}/>
            </ScrollView>
          </SafeAreaView>
        </Modal>}
      </>;
    }
    return <ScrollView contentContainerStyle={styles.page}>
      <Header subtitle="PROPERTY PORTFOLIO"/>
      <View style={styles.titleRow}><View><Text style={styles.pageTitle}>Our projects</Text><Text style={styles.muted}>{authUser.role==='admin'?'Manage project details, media, and plot inventory.':'Browse project details and available inventory.'}</Text></View>{authUser.role==='admin'&&<TouchableOpacity accessibilityLabel="Add project" style={styles.addCircle} onPress={openNewProject}><Ionicons name="add" color="#090909" size={25}/></TouchableOpacity>}</View>
      {authUser.role==='admin'&&!projects.some(item=>item.id===anjaniSrikaramImport.id||item.websiteUrl===anjaniSrikaramImport.websiteUrl)&&<Btn title="Import Anjani Srikaram layout (683 plots)" icon="download-outline" onPress={importAnjaniProject}/>}
      {projects.length===0&&<Text style={styles.empty}>No projects yet. Add a project to start its details and plot inventory.</Text>}
      {projects.map(item=>{
        const inventory=summarizeProjectInventory(item);
        const totalPlots=inventory.totalPlots ?? 'Not available';
        const availablePlots=inventory.availablePlots ?? 'Not available';
        const facingCounts=inventory.facingCounts || {};
        const facingValue=direction=>facingCounts[direction] ?? 'Not available';
        const cornerPlots=inventory.cornerPlots==null?'Not available':`${inventory.cornerPlots} marked`;
        const averagePrice=inventory.averagePrice==null?'Not available':`₹${(inventory.averagePrice/100000).toFixed(2)} L / plot (${inventory.pricedAvailablePlots} priced)`;
        return <TouchableOpacity key={item.id} activeOpacity={0.85} onPress={()=>{setSelectedProjectId(item.id);setPlotSearch('');setPlotDisplayLimit(100);}} style={styles.projectCard}>
          {item.coverMedia&&mediaUris[item.coverMedia.id]
            ? <Image source={{uri:mediaUris[item.coverMedia.id]}} resizeMode="cover" style={styles.projectListCover}/>
            : <View style={styles.projectIcon}><Ionicons name="business-outline" size={23} color={GOLD}/></View>}
          <View style={{flex:1,minWidth:0}}>
            <Text style={styles.leadName}>{item.name}</Text>
            <Text style={styles.leadPhone}>{item.location || 'Location not set'}</Text>
            <Text style={styles.metaText}>{item.type || 'Project'} · Total plots: {totalPlots}</Text>
            <Text style={[styles.metaText,{marginTop:4}]}>Available plots: {availablePlots} · East-facing: {facingValue('East')} · West-facing: {facingValue('West')} · South-facing: {facingValue('South')} · North-facing: {facingValue('North')}</Text>
            <Text style={[styles.metaText,{marginTop:3}]}>Corner plots: {cornerPlots}</Text>
            <Text style={[styles.metaText,{color:inventory.averagePrice==null?MUTED:GOLD,fontWeight:'700',marginTop:3}]}>Average price: {averagePrice}</Text>
          </View>
          <View style={{alignItems:'flex-end'}}><Text style={styles.activeTag}>{item.status}</Text><Ionicons name="chevron-forward" color={MUTED} size={18} style={{marginTop:8}}/></View>
        </TouchableOpacity>;
      })}
    </ScrollView>;
  };

  const Feedback = () => <ScrollView contentContainerStyle={styles.page}><Header subtitle="CUSTOMER VOICE"/><View style={styles.titleRow}><View><Text style={styles.pageTitle}>Customer feedback</Text><Text style={styles.muted}>{feedback.length} shared records</Text></View><TouchableOpacity accessibilityLabel="Add customer feedback" style={styles.addCircle} onPress={openFeedbackForm}><Ionicons name="add" color="#090909" size={25}/></TouchableOpacity></View><Text style={styles.muted}>Record customer experience and project feedback. Public testimonial use requires separate permission.</Text>{feedback.length===0?<Text style={styles.empty}>No feedback yet. Record feedback after speaking with a customer.</Text>:feedback.map(item=><View key={item.id} style={styles.feedbackCard}><View style={styles.followCardTop}><View style={{flex:1}}><Text style={styles.leadName}>{item.customerName || item.phone}</Text><Text style={styles.leadPhone}>{item.project || 'No project linked'} · {item.rating}/5</Text></View><TouchableOpacity accessibilityLabel="Delete feedback" onPress={()=>deleteFeedback(item.id)}><Ionicons name="trash-outline" color="#D77B70" size={19}/></TouchableOpacity></View><Text style={styles.feedbackMessage}>{item.message}</Text><Text style={styles.metaText}>{getLocalDateTime(item.recordedAt)} · {item.testimonialPermission?'Testimonial permission recorded':'Private feedback'}</Text></View>)}</ScrollView>;

  const More = () => <ScrollView contentContainerStyle={styles.page}>
    <Header subtitle="COMPANY WORKSPACE"/>
    <Text style={styles.pageTitle}>More</Text>
    <View style={styles.profileCard}>
      <Image accessibilityLabel="AP REALTY profile image" source={PROFILE_IMAGE} resizeMode="cover" style={{width:92,height:92,borderRadius:22,borderWidth:1,borderColor:'#59492B',backgroundColor:'#fff',marginBottom:12}}/>
      <Text style={styles.leadName}>AP REALTY</Text>
      <Text style={styles.muted}>Shared CRM · Signed in as {authUser.username} ({authUser.role})</Text>
      <Btn title="Sign out" outline icon="log-out-outline" onPress={signOut}/>
    </View>
    <View style={styles.projectInfo}>
      <Text style={styles.fieldLabel}>CHANGE YOUR PASSWORD</Text>
      <Field label="Current password" value={passwordDraft.currentPassword} onChangeText={value=>setPasswordDraft(old=>({...old,currentPassword:value}))} secureTextEntry/>
      <Field label="New password (12 characters minimum)" value={passwordDraft.newPassword} onChangeText={value=>setPasswordDraft(old=>({...old,newPassword:value}))} secureTextEntry/>
      <Btn title="Update password" outline onPress={changePassword}/>
    </View>
    {authUser.role==='admin'&&<View style={styles.projectInfo}>
      <Text style={styles.sectionTitle}>Employee accounts</Text>
      <Text style={[styles.metaText,{marginTop:5,marginBottom:10}]}>Administrators can manage accounts. Employees can use the shared CRM but cannot manage accounts.</Text>
      {users.map(user=><View key={user.id} style={styles.mediaEditRow}>
        <View style={{flex:1}}><Text style={styles.leadName}>{user.username} · {user.role}</Text><Text style={styles.metaText}>{user.active?'Active':'Disabled'}</Text></View>
        {Number(authUser.id)!==Number(user.id)&&<><TouchableOpacity onPress={()=>{setResetUserId(String(user.id));setResetPassword('');}}><Text style={[styles.link,{marginRight:12}]}>Reset password</Text></TouchableOpacity><TouchableOpacity onPress={()=>setUserActive(user)}><Text style={[styles.link,{color:user.active?'#D77B70':'#75C694'}]}>{user.active?'Disable':'Enable'}</Text></TouchableOpacity></>}
      </View>)}
      {!!resetUserId&&<View style={{marginTop:8}}>
        <Field label={`New password for ${users.find(user=>String(user.id)===resetUserId)?.username || 'account'} (12 characters minimum)`} value={resetPassword} onChangeText={setResetPassword} secureTextEntry/>
        <View style={{flexDirection:'row',gap:8}}><Btn title="Save password" small onPress={resetUserPassword}/><Btn title="Cancel" small outline onPress={()=>{setResetUserId('');setResetPassword('');}}/></View>
      </View>}
      <Text style={[styles.fieldLabel,{marginTop:12}]}>CREATE ACCOUNT</Text>
      <Field label="Username (3–64 letters, numbers, . _ -)" value={userDraft.username} onChangeText={value=>setUserDraft(old=>({...old,username:value}))}/>
      <Field label="Initial password (12 characters minimum)" value={userDraft.password} onChangeText={value=>setUserDraft(old=>({...old,password:value}))} secureTextEntry/>
      <Text style={styles.fieldLabel}>ROLE</Text>
      <View style={{flexDirection:'row',marginBottom:10}}>{['employee','admin'].map(role=><Pill key={role} text={role} active={userDraft.role===role} onPress={()=>setUserDraft(old=>({...old,role}))}/>)}</View>
      <Btn title="Create account" onPress={createUser}/>
    </View>}
    {[
      ['wallet','Payments & commissions','Coming in a future release'],
      ['bar-chart','Reports & analytics','Coming in a future release']
    ].map(([ic,title,detail])=><View key={title} style={styles.moreRow}><Ionicons name={ic} color={GOLD} size={20}/><View style={{flex:1,marginLeft:12}}><Text style={styles.leadName}>{title}</Text><Text style={styles.leadPhone}>{detail}</Text></View></View>)}
    <Text style={styles.version}>AP REALTY CRM · MVP 1.0.0</Text>
  </ScrollView>;

  const CustomerPortal = () => <ScrollView contentContainerStyle={styles.page}>
    <Header subtitle="CUSTOMER PORTAL"/>
    <View style={styles.titleRow}><View><Text style={styles.pageTitle}>Your profile</Text><Text style={styles.muted}>Only your profile and matching projects are shown here.</Text></View><TouchableOpacity onPress={signOut}><Text style={styles.link}>Sign out</Text></TouchableOpacity></View>
    <View style={styles.projectInfo}>
      {!portalProfile&&<Text style={[styles.projectInfoText,{marginBottom:14}]}>Complete your customer details to see projects that match your requirements. All required details must be saved before continuing.</Text>}
      <Field label="Name" value={customerDraft.fullName} onChangeText={value=>setCustomerDraft(old=>({...old,fullName:value}))}/>
      <Field label="Contact number" value={customerDraft.contactNumber} onChangeText={value=>setCustomerDraft(old=>({...old,contactNumber:value}))} keyboardType="phone-pad"/>
      <Field label="Preferred username (or email)" value={customerDraft.username || ''} onChangeText={value=>setCustomerDraft(old=>({...old,username:value}))} autoCapitalize="none" placeholder="Use a preferred name or email to sign in"/>
      <Field label="Email address" value={customerDraft.email} onChangeText={value=>setCustomerDraft(old=>({...old,email:value}))} keyboardType="email-address" autoCapitalize="none"/>
      <Text style={styles.fieldLabel}>REQUIREMENT</Text>
      <View style={{flexDirection:'row',marginBottom:12}}>{['Plots','Forming land'].map(requirement=><Pill key={requirement} text={requirement} active={customerDraft.requirement===requirement} onPress={()=>updateCustomerRequirement(requirement)}/>)}</View>
      {customerDraft.requirement==='Plots'
        ? <Field label="Plot size required" value={customerDraft.requirementDetails?.plotSize || ''} onChangeText={value=>updateCustomerRequirementDetail('plotSize',value)} placeholder="e.g. 200 sq. yd."/>
        : <>
          <Field label="Land size (optional)" value={customerDraft.requirementDetails?.landSize || ''} onChangeText={value=>updateCustomerRequirementDetail('landSize',value)} placeholder="e.g. 2 acres"/>
          <Text style={styles.fieldLabel}>LAND TYPE</Text>
          <View style={{flexDirection:'row',marginBottom:12}}>{['Padi','Semi-padi'].map(type=><Pill key={type} text={type} active={customerDraft.requirementDetails?.landType===type} onPress={()=>updateCustomerRequirementDetail('landType',type)}/>)}</View>
          <Text style={styles.fieldLabel}>INTENDED USE</Text>
          <View style={{flexDirection:'row',flexWrap:'wrap',marginBottom:12}}>{['Forming','Future layout plan','Factory construction','Godown','Other'].map(use=><Pill key={use} text={use} active={customerDraft.requirementDetails?.intendedUse===use} onPress={()=>updateCustomerRequirementDetail('intendedUse',use)}/>)}</View>
          {customerDraft.requirementDetails?.intendedUse==='Other'&&<Field label="Intended use" value={customerDraft.requirementDetails?.otherUse || ''} onChangeText={value=>updateCustomerRequirementDetail('otherUse',value)}/>}
        </>}
      <Field label="Preferred location" value={customerDraft.requirementDetails?.location || ''} onChangeText={value=>updateCustomerRequirementDetail('location',value)} placeholder="Area, town, or district"/>
      <Field label="Budget" value={customerDraft.requirementDetails?.budget || ''} onChangeText={value=>updateCustomerRequirementDetail('budget',value)} placeholder="Your approximate budget"/>
      <Text style={styles.fieldLabel}>EXPECTED SITE VISIT</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap',marginBottom:10}}>{['Immediately','Within 1 week','Within 1 month','Later'].map(timeline=><Pill key={timeline} text={timeline} active={customerDraft.requirementDetails?.visitTimeline===timeline} onPress={()=>updateCustomerRequirementDetail('visitTimeline',timeline)}/>)}</View>
      <Btn disabled={portalBusy} title={portalBusy?'Saving…':portalProfile?'Save profile':'Save details and find projects'} onPress={saveCustomerProfile}/>
      {!!portalNotice&&<Text accessibilityRole="status" style={{color:'#75C694',fontSize:12,lineHeight:18,marginTop:12}}>{portalNotice}</Text>}
      {!!portalError&&<Text accessibilityRole="alert" style={{color:'#E28A80',fontSize:12,lineHeight:18,marginTop:12}}>{portalError}</Text>}
    </View>
    {portalProfile&&<>
      <Text style={styles.sectionTitle}>Projects matching your requirement</Text>
      {portalProjects.length===0
        ? <Text style={styles.empty}>No matching projects are available for this requirement and location yet.</Text>
        : portalProjects.map(project=><View key={project.id} style={styles.projectInfo}>
          <Text style={styles.leadName}>{project.name}</Text>
          <Text style={styles.leadPhone}>{project.customerCategory || project.type || customerDraft.requirement} · {project.location || 'Location not specified'}</Text>
          {!!project.status&&<Text style={[styles.activeTag,{marginTop:8}]}>{project.status}</Text>}
          {!!project.approvalStatus&&<Text style={[styles.projectInfoText,{marginTop:8}]}>Approval: {project.approvalStatus}{project.approvalAuthority?` · ${project.approvalAuthority}`:''}</Text>}
          {!!project.description&&<Text style={[styles.projectInfoText,{marginTop:10}]}>{project.description}</Text>}
          {!!project.facilities&&<Text style={[styles.projectInfoText,{marginTop:8}]}>Facilities: {project.facilities}</Text>}
          {!!project.nearbyDevelopments&&<Text style={[styles.metaText,{marginTop:8}]}>Nearby: {project.nearbyDevelopments}</Text>}
        </View>)}
    </>}
  </ScrollView>;

  if (authChecking || (authUser && (authUser.role==='customer'?!portalReady:!loaded))) {
    return <SafeAreaView style={styles.safe}><ExpoStatusBar style="light"/><View style={{flex:1,justifyContent:'center',padding:24}}><Text style={styles.sectionTitle}>Connecting to AP REALTY CRM…</Text>{!!authError&&<Text style={[styles.projectInfoText,{marginTop:12}]}>{authError}</Text>}</View></SafeAreaView>;
  }
  if (!authUser) {
    return <SafeAreaView style={styles.safe}><ExpoStatusBar style="light"/><KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1}}>
      <ScrollView contentContainerStyle={{flexGrow:1,justifyContent:'center',padding:24}} keyboardShouldPersistTaps="handled">
        <View style={styles.profileCard}>
          <Image accessibilityLabel="AP REALTY profile image" source={PROFILE_IMAGE} resizeMode="cover" style={{width:82,height:82,borderRadius:20,borderWidth:1,borderColor:'#59492B',backgroundColor:'#fff',marginBottom:16}}/>
          <Text style={styles.brand}>AP <Text style={{color:GOLD}}>REALTY</Text></Text>
          <Text style={[styles.subBrand,{marginTop:6,marginBottom:22}]}>{authMode==='login'?'SECURE SIGN IN':'CUSTOMER REGISTRATION'}</Text>
          {!!authError&&<Text accessibilityRole="alert" style={{color:'#E28A80',fontSize:12,marginBottom:12}}>{authError}</Text>}
          {!!authNotice&&<Text accessibilityRole="alert" style={{color:'#75C694',fontSize:12,marginBottom:12,textAlign:'center'}}>{authNotice}</Text>}
          {authMode==='login'
            ? <>
              <Field label="Username or email" value={loginUsername} onChangeText={setLoginUsername} autoCapitalize="none"/>
              <Field label="Password" value={loginPassword} onChangeText={setLoginPassword} secureTextEntry/>
              <Btn title={authBusy?'Signing in…':'Sign in'} onPress={signIn}/>
              <Text style={{color:'#B1A78F',fontSize:12,lineHeight:18,textAlign:'center',marginTop:20}}>New to AP REALTY? Create an account to share your property needs and discover matching projects.</Text>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={authBusy}
                onPress={()=>{setAuthMode('register');setAuthError('');setAuthNotice('');}}
                style={[styles.btn,{marginTop:12,paddingVertical:16,opacity:authBusy?0.6:1}]}
                activeOpacity={0.85}
              >
                <Ionicons name="person-add-outline" size={20} color="#090909" style={{marginRight:9}}/>
                <Text style={styles.btnText}>Create a Customer Account</Text>
              </TouchableOpacity>
            </>
            : <>
              <Text style={{color:'#B1A78F',fontSize:12,lineHeight:18,marginBottom:16,textAlign:'center'}}>Create your login with an email and password. After signing in, add your contact details and property requirements.</Text>
              <Field label="Email address" value={customerDraft.email} onChangeText={value=>setCustomerDraft(old=>({...old,email:value}))} keyboardType="email-address" autoCapitalize="none"/>
              <Field label="Password (12 characters minimum)" value={customerDraft.password} onChangeText={value=>setCustomerDraft(old=>({...old,password:value}))} secureTextEntry/>
              <Btn disabled={authBusy} title={authBusy?'Creating account…':'Create account'} onPress={registerCustomer}/>
              <TouchableOpacity onPress={()=>{setAuthMode('login');setAuthError('');setAuthNotice('');}} style={{padding:14,alignItems:'center'}}><Text style={styles.link}>Back to sign in</Text></TouchableOpacity>
            </>}
        </View>
      </ScrollView>
    </KeyboardAvoidingView></SafeAreaView>;
  }

  if (authUser.role==='customer') return <SafeAreaView style={styles.safe}><ExpoStatusBar style="light"/><CustomerPortal/></SafeAreaView>;

  const navigationTabs=[['Home','grid-outline'],['Customers','people-outline'],['Follow-ups','calendar-outline'],['Projects','business-outline'],...(authUser.role==='admin'?[['Feedback','chatbox-ellipses-outline']]:[]),['More','menu-outline']];
  return <SafeAreaView style={styles.safe}><ExpoStatusBar style="light"/>{!!syncError&&<View style={{backgroundColor:'#3A211C',padding:10,flexDirection:'row',alignItems:'center',gap:10}}><Text style={{color:'#F0C2B9',fontSize:11,flex:1}}>{syncError}</Text><TouchableOpacity onPress={()=>refreshServerState().catch(error=>Alert.alert('Refresh failed',error.message))}><Text style={styles.link}>Reload</Text></TouchableOpacity></View>}<View style={{flex:1}}>{tab==='Home'?Home():tab==='Customers'?Leads():tab==='Feedback'&&authUser.role==='admin'?Feedback():tab==='Follow-ups'?FollowUps():tab==='Projects'?Projects():More()}</View><View style={styles.nav}>{navigationTabs.map(([t,ic])=><TouchableOpacity key={t} style={styles.navItem} onPress={()=>setTab(t)}><Ionicons name={ic} size={20} color={tab===t?GOLD:'#777'}/><Text style={[styles.navText,tab===t&&{color:GOLD}]}>{t}</Text></TouchableOpacity>)}</View>
    <Modal visible={modal} animationType="slide" transparent onRequestClose={()=>setModal(false)}>
      <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={styles.modalShade}>
        <View style={styles.modalCard}>
          <View style={styles.modalHead}><Text style={styles.modalTitle}>{editing?'Customer details':'Add new lead'}</Text><TouchableOpacity accessibilityLabel="Close customer form" onPress={()=>setModal(false)}><Ionicons name="close" size={24} color="#fff"/></TouchableOpacity></View>
          <ScrollView keyboardShouldPersistTaps="handled">
            {!editing&&<View style={{flexDirection:'row',gap:8}}>{Platform.OS!=='web'&&<Btn title="Phone contact" small outline icon="person-add-outline" onPress={importPhoneContact}/>}<Btn title="Attach photo" small outline icon="image-outline" onPress={attachCustomerPhoto}/></View>}
            {form.photoUri&&<View style={{marginTop:10,marginBottom:4}}><Image source={{uri:form.photoUri}} resizeMode="cover" style={{width:'100%',height:170,borderRadius:12,borderWidth:1,borderColor:'#3B3322'}}/><TouchableOpacity onPress={()=>setForm({...form,photoUri:''})} style={{alignSelf:'flex-end',padding:8}}><Text style={{color:'#D77B70',fontSize:11,fontWeight:'700'}}>Remove photo</Text></TouchableOpacity></View>}
            <Field label="Customer name (optional)" value={form.name} onChangeText={v=>setForm({...form,name:v})}/>
            <Field label="Phone number *" value={form.phone} onChangeText={v=>setForm({...form,phone:v})} keyboardType="phone-pad"/>
            {editing&&<View style={{flexDirection:'row',gap:8,marginBottom:12}}><Btn title="Call customer" small icon="call-outline" onPress={()=>callCustomer(form.phone,form.doNotCall)}/><Btn title="Copy number" small outline icon="copy-outline" onPress={()=>copyPhone(form.phone)}/></View>}
            <Field label="Lead source" value={form.source} onChangeText={v=>setForm({...form,source:v})} placeholder="Photo import / referral / website"/>
            <Field label="Interested project" value={form.project} onChangeText={v=>setForm({...form,project:v})} placeholder="Choose or enter project name"/>
            <Field label="Property requirements" value={form.propertyInterest} onChangeText={v=>setForm({...form,propertyInterest:v})} placeholder="Plot size, facing, property type, etc." multiline/>
            <Field label="Preferred area" value={form.preferredLocation} onChangeText={v=>setForm({...form,preferredLocation:v})} placeholder="Area or location"/>
            <Field label="Budget" value={form.budget} onChangeText={v=>setForm({...form,budget:v})} placeholder="e.g. ₹15–20 Lakhs"/>
            <Field label="Purchase timeline" value={form.purchaseTimeline} onChangeText={v=>setForm({...form,purchaseTimeline:v})} placeholder="Immediately / 3 months / researching"/>
            <Field label="Preferred call time" value={form.preferredCallTime} onChangeText={v=>setForm({...form,preferredCallTime:v})} placeholder="Ask customer and record their preference"/>
            <Text style={styles.fieldLabel}>Contact permission</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:14}}>{['Unknown','Permission confirmed','Do not call'].map(value=><Pill key={value} text={value} active={form.consentStatus===value} onPress={()=>{
              const isOptedOut = form.doNotCall || form.consentStatus === 'Do not call';
              const remainsOptedOut = isOptedOut && value !== 'Permission confirmed';
              setForm({...form,consentStatus:remainsOptedOut?'Do not call':value,doNotCall:remainsOptedOut||value==='Do not call'});
            }}/>)}</ScrollView>
            <Field label="Next follow-up date (YYYY-MM-DD)" value={form.nextFollowUp} onChangeText={v=>setForm({...form,nextFollowUp:v})} placeholder="Set after speaking with the customer"/>
            {editing&&<><Text style={styles.fieldLabel}>Call result (manual call only)</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:14}}>{callOutcomes.map(value=><Pill key={value} text={value} active={form.callOutcome===value} onPress={()=>setForm({...form,callOutcome:value,consentStatus:value==='Do not call'?'Do not call':form.consentStatus,doNotCall:value==='Do not call'||form.doNotCall})}/>)}</ScrollView>{!!form.callOutcome&&<Field label="Call notes" value={form.callNotes} onChangeText={v=>setForm({...form,callNotes:v})} placeholder="What did the customer say?" multiline/>}</>}
            <Text style={styles.fieldLabel}>Lead status</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:14}}>{statuses.map(s=><Pill key={s} text={s} active={form.status===s} onPress={()=>setForm({...form,status:s})}/>)}</ScrollView>
            <Field label="Other notes" value={form.notes} onChangeText={v=>setForm({...form,notes:v})} multiline/>
            {editing&&(leads.find(lead=>lead.id===editing)?.callHistory||[]).length>0&&<View style={{marginTop:4,marginBottom:8}}><Text style={styles.fieldLabel}>Call history</Text>{[...(leads.find(lead=>lead.id===editing)?.callHistory||[])].reverse().map((entry,index)=><View key={`${entry.occurredAt}-${index}`} style={styles.historyRow}><Text style={styles.leadName}>{entry.outcome}</Text><Text style={styles.leadPhone}>{getLocalDateTime(entry.occurredAt)}</Text>{entry.notes&&<Text style={styles.metaText}>{entry.notes}</Text>}</View>)}</View>}
            <Btn title={editing?'Save customer details':'Save lead'} onPress={saveLead}/>
            {editing&&authUser.role==='admin'&&<TouchableOpacity onPress={()=>{setModal(false);deleteLead(editing);}} style={{padding:15,alignItems:'center'}}><Text style={{color:'#D77B70',fontWeight:'700'}}>Delete this lead</Text></TouchableOpacity>}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
    <Modal visible={ocrModal} animationType="slide" transparent onRequestClose={()=>!ocrBusy&&setOcrModal(false)}>
      <View style={styles.modalShade}>
        <View style={styles.modalCard}>
          <View style={styles.modalHead}><Text style={styles.modalTitle}>Review photo numbers</Text><TouchableOpacity accessibilityLabel="Close photo review" disabled={ocrBusy} onPress={()=>setOcrModal(false)}><Ionicons name="close" size={24} color="#fff"/></TouchableOpacity></View>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.muted}>{ocrBusy?`Reading image on this device: ${ocrProgress}%`:'Check every number before importing. Names are optional; duplicate numbers are skipped.'}</Text>
            {!!ocrImageUri&&<Image source={{uri:ocrImageUri}} resizeMode="contain" style={{width:'100%',height:145,marginBottom:12,borderRadius:10,backgroundColor:'#1C1C1C'}}/>}
            {!ocrBusy&&ocrRows.map((row,index)=>{
              const normalized=normalizeIndianPhone(row.phone);
              const duplicate=leads.some(lead=>normalizeIndianPhone(lead.phone)===normalized);
              return <View key={row.id} style={styles.ocrRow}><Text style={styles.fieldLabel}>Contact {index+1}{duplicate?' · already in leads':''}</Text><Field label="Name (optional)" value={row.name} onChangeText={value=>setOcrRows(old=>old.map(item=>item.id===row.id?{...item,name:value}:item))}/><Field label="Phone number" value={row.phone} onChangeText={value=>setOcrRows(old=>old.map(item=>item.id===row.id?{...item,phone:value}:item))} keyboardType="phone-pad"/><TouchableOpacity onPress={()=>setOcrRows(old=>old.filter(item=>item.id!==row.id))} style={{alignSelf:'flex-end',padding:8}}><Text style={{color:'#D77B70',fontWeight:'700'}}>Remove number</Text></TouchableOpacity></View>;
            })}
            {!ocrBusy&&ocrRows.length===0&&<Text style={styles.empty}>No numbers ready to review.</Text>}
            {!ocrBusy&&<Btn title="Add missing number" outline icon="add-circle-outline" onPress={()=>setOcrRows(old=>[...old,{id:`manual-${Date.now()}`,phone:'',name:''}])}/>}
            {!ocrBusy&&ocrRows.length>0&&<Btn title="Import reviewed numbers" onPress={confirmOcrImport}/>}
          </ScrollView>
        </View>
      </View>
    </Modal>
    <Modal visible={projectModal} animationType="slide" transparent onRequestClose={closeProjectEditor}>
      <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={styles.modalShade}>
        <View style={styles.modalCard}>
          <View style={styles.modalHead}><Text style={styles.modalTitle}>{projectDraft?.id?'Edit project':'Add project'}</Text><TouchableOpacity accessibilityLabel="Close project form" onPress={closeProjectEditor}><Ionicons name="close" size={24} color="#fff"/></TouchableOpacity></View>
          {projectDraft&&<ScrollView keyboardShouldPersistTaps="handled">
            <Field label="Project name *" value={projectDraft.name} onChangeText={value=>setProjectDraft(old=>({...old,name:value}))} placeholder="Enter project name"/>
            <Field label="Project location" value={projectDraft.location} onChangeText={value=>setProjectDraft(old=>({...old,location:value}))} placeholder="Area, city"/>
            <Text style={styles.fieldLabel}>CUSTOMER REQUIREMENT TYPE</Text>
            <View style={{flexDirection:'row',marginBottom:12}}>{['Plots','Forming land'].map(category=><Pill key={category} text={category} active={projectDraft.customerCategory===category} onPress={()=>setProjectDraft(old=>({...old,customerCategory:category}))}/>)}</View>
            <Field label="Project type" value={projectDraft.type} onChangeText={value=>setProjectDraft(old=>({...old,type:value}))} placeholder="Open plots / township / apartments"/>
            <Field label="Approval status" value={projectDraft.approvalStatus || ''} onChangeText={value=>setProjectDraft(old=>({...old,approvalStatus:value}))} placeholder="e.g. NUDA Approved"/>
            <Field label="Approval authority" value={projectDraft.approvalAuthority || ''} onChangeText={value=>setProjectDraft(old=>({...old,approvalAuthority:value}))} placeholder="e.g. Nellore Urban Development Authority (NUDA)"/>
            <Field label="Approval notes / verification" value={projectDraft.approvalNote || ''} onChangeText={value=>setProjectDraft(old=>({...old,approvalNote:value}))} placeholder="Source of approval information and any verification notes" multiline/>
            <Text style={styles.fieldLabel}>Project status</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:14}}>{['Active','Upcoming','On Hold','Completed'].map(status=><Pill key={status} text={status} active={projectDraft.status===status} onPress={()=>setProjectDraft(old=>({...old,status}))}/>)}</ScrollView>
            <Field label="Nearby developments" value={projectDraft.nearbyDevelopments || ''} onChangeText={value=>setProjectDraft(old=>({...old,nearbyDevelopments:value}))} placeholder="Nearby landmarks, roads, or developments" multiline/>
            <Field label="Facilities and amenities" value={projectDraft.facilities || ''} onChangeText={value=>setProjectDraft(old=>({...old,facilities:value}))} placeholder="Roads, water, power, parks, etc." multiline/>
            <Field label="Project description" value={projectDraft.description || ''} onChangeText={value=>setProjectDraft(old=>({...old,description:value}))} placeholder="Describe this project" multiline/>
            <Text style={styles.fieldLabel}>SOCIAL MEDIA LINKS (INSTAGRAM, FACEBOOK, ETC.)</Text>
            {(projectDraft.socialLinks || []).map((link,index)=><View key={index} style={{backgroundColor:PANEL,borderRadius:10,padding:10,marginBottom:8}}>
              <Field label={`Platform ${index+1}`} value={link.platform || ''} onChangeText={value=>updateProjectSocialLink(index,'platform',value)} placeholder="Instagram, Facebook, YouTube, etc."/>
              <Field label="Post or profile URL" value={link.url || ''} onChangeText={value=>updateProjectSocialLink(index,'url',value)} placeholder="Paste the social media link"/>
              <TouchableOpacity accessibilityLabel={`Remove social media link ${index+1}`} onPress={()=>removeProjectSocialLink(index)} style={{alignSelf:'flex-end',padding:6}}><Text style={{color:'#D77B70',fontSize:11,fontWeight:'700'}}>Remove link</Text></TouchableOpacity>
            </View>)}
            <Btn title="Add social media link" outline icon="add-circle-outline" onPress={addProjectSocialLink}/>
            <Text style={styles.fieldLabel}>Cover photo</Text>
            {projectDraft.coverMedia&&<View style={styles.mediaEditRow}>
              {mediaUris[projectDraft.coverMedia.id]&&<Image source={{uri:mediaUris[projectDraft.coverMedia.id]}} resizeMode="cover" style={styles.mediaEditThumb}/>}
              <Text numberOfLines={2} style={[styles.metaText,{flex:1}]}>{projectDraft.coverMedia.name}</Text>
              <TouchableOpacity accessibilityLabel="Remove cover photo" onPress={()=>setProjectDraft(old=>({...old,coverMedia:null}))}><Ionicons name="close-circle" color="#D77B70" size={22}/></TouchableOpacity>
            </View>}
            <Btn title={projectDraft.coverMedia?'Replace cover photo':'Upload cover photo'} outline icon="image-outline" onPress={()=>chooseProjectMedia('image','cover')}/>
            <Text style={[styles.fieldLabel,{marginTop:18}]}>Project gallery</Text>
            {(projectDraft.media || []).map(reference=><View key={reference.id} style={styles.mediaEditRow}>
              {reference.kind==='image'&&mediaUris[reference.id]&&<Image source={{uri:mediaUris[reference.id]}} resizeMode="cover" style={styles.mediaEditThumb}/>}
              <Ionicons name={reference.kind==='video'?'videocam-outline':'image-outline'} color={GOLD} size={20}/>
              <Text numberOfLines={2} style={[styles.metaText,{flex:1}]}>{reference.name}</Text>
              <TouchableOpacity accessibilityLabel={`Remove ${reference.kind}`} onPress={()=>setProjectDraft(old=>({...old,media:(old.media || []).filter(item=>item.id!==reference.id)}))}><Ionicons name="close-circle" color="#D77B70" size={22}/></TouchableOpacity>
            </View>)}
            <View style={{flexDirection:'row',gap:8}}>
              <View style={{flex:1}}><Btn title="Add photos" small outline icon="images-outline" onPress={()=>chooseProjectMedia('image','gallery')}/></View>
              <View style={{flex:1}}><Btn title="Add video" small outline icon="videocam-outline" onPress={()=>chooseProjectMedia('video','gallery')}/></View>
            </View>
            <Btn title="Save project" onPress={saveProject}/>
          </ScrollView>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
    <Modal visible={plotImportModal} animationType="slide" transparent onRequestClose={()=>setPlotImportModal(false)}>
      <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={styles.modalShade}>
        <View style={styles.modalCard}>
          <View style={styles.modalHead}><Text style={styles.modalTitle}>Review plot document</Text><TouchableOpacity accessibilityLabel="Close plot document review" onPress={()=>setPlotImportModal(false)}><Ionicons name="close" size={24} color="#fff"/></TouchableOpacity></View>
          <Text style={styles.muted}>{plotImportFileName}</Text>
          <Text style={[styles.projectInfoText,{marginBottom:12}]}>{plotImportRows.length} plot records read · {plotImportRows.filter(plot=>plot.status==='Available').length} marked available. Check uncertain statuses before importing. Only Available plots will appear in the project inventory.</Text>
          <ScrollView keyboardShouldPersistTaps="handled" style={{maxHeight:'68%'}}>
            {plotImportRows.map((plot,index)=><View key={plot.id} style={[styles.projectInfo,{marginBottom:9}]}>
              <Text style={styles.leadName}>Plot {plot.plotNumber}{plot.phase?` · ${plot.phase}`:''}</Text>
              <Text style={[styles.metaText,{marginTop:5}]}>{[
                plot.facing || 'Facing not specified',
                plot.dimensions || '',
                plot.areaSqFt ? `${Number(plot.areaSqFt.toFixed(2)).toLocaleString('en-IN')} sq ft` : '',
                plot.isCorner ? 'Corner' : '',
                plot.price !== '' ? money(plot.price) : ''
              ].filter(Boolean).join(' · ')}</Text>
              <Text style={[styles.fieldLabel,{marginTop:10}]}>Availability from document: {plot.status}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {plotImportStatuses.map(status=><Pill key={`${plot.id}-${status}`} text={status} active={plot.status===status} onPress={()=>setPlotImportRows(old=>old.map((row,rowIndex)=>rowIndex===index?{...row,status}:row))}/>)}
              </ScrollView>
            </View>)}
          </ScrollView>
          <Btn title={`Import ${plotImportRows.filter(plot=>plot.status==='Available').length} available · save all statuses`} onPress={confirmPlotDocumentImport}/>
          <Text style={[styles.metaText,{marginTop:8,textAlign:'center'}]}>Matching plot numbers update existing records. Duplicate rows in this document are skipped.</Text>
        </View>
      </KeyboardAvoidingView>
    </Modal>
    <Modal visible={plotModal} animationType="slide" transparent onRequestClose={()=>setPlotModal(false)}>
      <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={styles.modalShade}>
        <View style={styles.modalCard}>
          <View style={styles.modalHead}><Text style={styles.modalTitle}>{editingPlotId?'Edit plot':'Add plot'}</Text><TouchableOpacity accessibilityLabel="Close plot form" onPress={()=>setPlotModal(false)}><Ionicons name="close" size={24} color="#fff"/></TouchableOpacity></View>
          {plotDraft&&<ScrollView keyboardShouldPersistTaps="handled">
            <Field label="Plot number *" value={plotDraft.plotNumber} onChangeText={value=>setPlotDraft(old=>({...old,plotNumber:value}))} placeholder="e.g. A-01"/>
            <Text style={styles.fieldLabel}>Phase</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:14}}>{plotPhases.slice(0,3).map(phase=><Pill key={phase} text={phase} active={plotDraft.phase===phase} onPress={()=>setPlotDraft(old=>({...old,phase}))}/>)}</ScrollView>
            <Field label="Dimensions" value={plotDraft.dimensions} onChangeText={value=>setPlotDraft(old=>({...old,dimensions:value}))} placeholder="E: 33', W: 33', N: 60', S: 60'"/>
            <Field label={plotDraft.sourceShapeId?'Area (square feet, if known)':'Area (square feet, calculated if left blank)'} value={plotDraft.areaSqFt} onChangeText={value=>setPlotDraft(old=>({...old,areaSqFt:value.replace(/[^0-9.]/g,'')}))} keyboardType="decimal-pad" placeholder="Calculated from dimensions when available"/>
            {calculatePlotMeasurements(plotDraft)&&<Text style={[styles.metaText,{marginBottom:12}]}>{formatPlotMeasurements(plotDraft)}</Text>}
            <Text style={styles.fieldLabel}>Facing</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:14}}>{plotFacings.map(facing=><Pill key={facing} text={facing} active={plotDraft.facing===facing} onPress={()=>setPlotDraft(old=>({...old,facing}))}/>)}</ScrollView>
            <Text style={styles.fieldLabel}>Corner plot</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:14}}>{[{label:'No',value:false},{label:'Yes',value:true}].map(option=><Pill key={option.label} text={option.label} active={plotDraft.isCorner===option.value} onPress={()=>setPlotDraft(old=>({...old,isCorner:option.value}))}/>)}</ScrollView>
            <Field label={projects.find(item=>item.id===plotDraft.projectId)?.mapRecordCount?'Plot price override (₹, optional)':'Plot price (₹, optional)'} value={plotDraft.price} onChangeText={value=>setPlotDraft(old=>({...old,price:value.replace(/[^0-9.]/g,'')}))} keyboardType="decimal-pad" placeholder={projects.find(item=>item.id===plotDraft.projectId)?.mapRecordCount?'Leave blank to use this phase price':'Enter this plot\'s price in rupees'}/>
            {plotDraft.sourceShapeId
              ? <><Field label="Original map status text" value={plotDraft.status} onChangeText={value=>setPlotDraft(old=>({...old,status:value}))}/><View style={{flexDirection:'row',alignItems:'center',gap:8,marginBottom:12}}><View style={{width:15,height:15,borderRadius:3,backgroundColor:plotDraft.statusColor||'#777',borderWidth:1,borderColor:'#aaa'}}/><Text style={styles.metaText}>Map background {plotDraft.statusColor || 'not recorded'} · {classifySourcePlotStatus(plotDraft.statusColor)||'Other'}</Text></View>{plotDraft.sourceTooltip&&<Text style={[styles.metaText,{marginBottom:12}]}>{plotDraft.sourceTooltip}</Text>}</>
              : <><Text style={styles.fieldLabel}>Availability</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:14}}>{(projects.find(project=>project.id===plotDraft.projectId)?.mapRecordCount?sourcePlotStatuses:plotStatuses).map(status=><Pill key={status} text={status} active={plotDraft.status===status} onPress={()=>setPlotDraft(old=>({...old,status}))}/>)}</ScrollView></>}
            <Btn title={editingPlotId?'Save plot':'Add plot'} onPress={savePlot}/>
          </ScrollView>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
    <Modal visible={feedbackModal} animationType="slide" transparent onRequestClose={()=>setFeedbackModal(false)}>
      <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={styles.modalShade}>
        <View style={styles.modalCard}>
          <View style={styles.modalHead}><Text style={styles.modalTitle}>Record feedback</Text><TouchableOpacity accessibilityLabel="Close feedback form" onPress={()=>setFeedbackModal(false)}><Ionicons name="close" size={24} color="#fff"/></TouchableOpacity></View>
          <ScrollView keyboardShouldPersistTaps="handled">
            {leads.length>0&&<><Text style={styles.fieldLabel}>Link an existing customer</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:14}}>{leads.map(lead=><Pill key={lead.id} text={lead.name||lead.phone} active={feedbackForm.leadId===lead.id} onPress={()=>setFeedbackForm(old=>({...old,leadId:lead.id,customerName:lead.name||'',phone:lead.phone||'',project:lead.project||old.project}))}/>)}</ScrollView></>}
            <Field label="Customer name or phone" value={feedbackForm.customerName} onChangeText={value=>setFeedbackForm(old=>({...old,leadId:'',customerName:value}))} placeholder="Required unless linked to a customer"/>
            <Field label="Phone number (optional)" value={feedbackForm.phone} onChangeText={value=>setFeedbackForm(old=>({...old,leadId:'',phone:value}))} keyboardType="phone-pad"/>
            <Text style={styles.fieldLabel}>Project</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:10}}>{projects.map(project=><Pill key={project.id} text={project.name} active={feedbackForm.project===project.name} onPress={()=>setFeedbackForm(old=>({...old,project:project.name}))}/>)}</ScrollView>
            <Field label="Project name (optional)" value={feedbackForm.project} onChangeText={value=>setFeedbackForm(old=>({...old,project:value}))} placeholder="Select above or enter a project"/>
            <Text style={styles.fieldLabel}>Customer rating</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:14}}>{[1,2,3,4,5].map(rating=><Pill key={rating} text={`${rating}/5`} active={feedbackForm.rating===rating} onPress={()=>setFeedbackForm(old=>({...old,rating}))}/>)}</ScrollView>
            <Field label="Feedback *" value={feedbackForm.message} onChangeText={value=>setFeedbackForm(old=>({...old,message:value}))} placeholder="What did the customer say about the project or experience?" multiline/>
            <Text style={styles.fieldLabel}>Permission to share as a public testimonial</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:14}}>{[{label:'No, keep private',value:false},{label:'Yes, permission recorded',value:true}].map(option=><Pill key={option.label} text={option.label} active={feedbackForm.testimonialPermission===option.value} onPress={()=>setFeedbackForm(old=>({...old,testimonialPermission:option.value}))}/>)}</ScrollView>
            <Btn title="Save feedback" onPress={saveFeedback}/>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  </SafeAreaView>;
}

const styles = StyleSheet.create({ safe:{flex:1,backgroundColor:BG}, page:{paddingHorizontal:18,paddingTop:12,paddingBottom:110,flexGrow:1}, header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:24}, brand:{fontSize:23,fontWeight:'900',letterSpacing:2,color:'#F4F0E8'},subBrand:{fontSize:8,letterSpacing:1.6,color:MUTED,marginTop:3},avatar:{width:40,height:40,borderRadius:14,borderWidth:1,borderColor:'#59492B',alignItems:'center',justifyContent:'center',backgroundColor:'#19150D'},greeting:{fontSize:13,color:MUTED},pageTitle:{fontSize:25,fontWeight:'800',color:'#F5F2EA',marginTop:4,marginBottom:16},statsGrid:{flexDirection:'row',flexWrap:'wrap',gap:10,marginBottom:25},stat:{width:'48%',backgroundColor:PANEL,borderRadius:15,borderWidth:1,borderColor:'#26231D',padding:15},statTop:{flexDirection:'row',alignItems:'center',gap:7},statLabel:{fontSize:9,color:MUTED,letterSpacing:1,fontWeight:'700'},statValue:{fontSize:29,color:GOLD,fontWeight:'800',marginTop:12},sectionHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:12,marginTop:4},sectionTitle:{fontSize:16,color:'#F5F2EA',fontWeight:'700'},link:{color:GOLD,fontSize:12,fontWeight:'700'},leadCard:{backgroundColor:PANEL,borderRadius:15,borderWidth:1,borderColor:'#272727',padding:14,marginBottom:10},leadTop:{flexDirection:'row',alignItems:'center',gap:11},initial:{width:39,height:39,borderRadius:13,backgroundColor:'#302716',alignItems:'center',justifyContent:'center'},initialText:{fontSize:17,color:GOLD,fontWeight:'800'},leadName:{fontSize:14,color:'#F5F2EA',fontWeight:'700'},leadPhone:{fontSize:11,color:MUTED,marginTop:3},statusDot:{width:8,height:8,borderRadius:5},leadMeta:{flexDirection:'row',justifyContent:'space-between',marginTop:13,paddingTop:10,borderTopWidth:1,borderTopColor:'#292929'},metaText:{fontSize:10,color:'#B1A78F'},leadBottom:{flexDirection:'row',justifyContent:'space-between',marginTop:10},followText:{fontSize:10,color:GOLD},statusText:{fontSize:10,color:GOLD,fontWeight:'700'},titleRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},addCircle:{width:42,height:42,borderRadius:14,backgroundColor:GOLD,alignItems:'center',justifyContent:'center'},muted:{fontSize:11,color:MUTED,marginTop:-9,marginBottom:15},search:{backgroundColor:PANEL,borderRadius:12,borderWidth:1,borderColor:'#303030',paddingHorizontal:14,paddingVertical:12,color:'#fff',marginBottom:12,fontSize:13},pill:{paddingHorizontal:13,paddingVertical:9,borderRadius:20,borderWidth:1,borderColor:'#37332A',marginRight:7,backgroundColor:'#141414'},pillActive:{backgroundColor:GOLD,borderColor:GOLD},pillText:{fontSize:11,color:'#BDB5A5',fontWeight:'600'},empty:{color:MUTED,textAlign:'center',marginTop:35,fontSize:13},nav:{height:68,backgroundColor:'#111',borderTopWidth:1,borderTopColor:'#29251C',flexDirection:'row',justifyContent:'space-around',alignItems:'center',paddingBottom:5},navItem:{alignItems:'center',justifyContent:'center',gap:4,flex:1},navText:{fontSize:9,color:'#777'},followRow:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:PANEL,padding:12,borderRadius:13,marginBottom:9},dateBox:{width:43,height:43,borderRadius:11,backgroundColor:'#302716',alignItems:'center',justifyContent:'center'},dateDay:{fontSize:16,color:GOLD,fontWeight:'800'},dateMonth:{fontSize:9,color:'#C5B58F'},followCard:{backgroundColor:PANEL,padding:15,borderRadius:14,borderWidth:1,borderColor:'#292929',marginTop:10},projectCard:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:PANEL,padding:14,borderRadius:14,borderWidth:1,borderColor:'#292929',marginTop:11},projectIcon:{width:44,height:44,borderRadius:13,backgroundColor:'#302716',alignItems:'center',justifyContent:'center'},activeTag:{fontSize:10,color:'#75C694',fontWeight:'700'},profileCard:{alignItems:'center',backgroundColor:PANEL,padding:25,borderRadius:16,marginBottom:15,borderWidth:1,borderColor:'#332A19'},avatarLarge:{width:58,height:58,borderRadius:19,backgroundColor:'#302716',alignItems:'center',justifyContent:'center',marginBottom:12},moreRow:{flexDirection:'row',alignItems:'center',paddingVertical:15,borderBottomWidth:1,borderBottomColor:'#292929'},btn:{backgroundColor:GOLD,padding:14,borderRadius:12,alignItems:'center',justifyContent:'center',flexDirection:'row',marginTop:12},btnOutline:{backgroundColor:'transparent',borderWidth:1,borderColor:GOLD},btnSmall:{padding:8},btnText:{fontSize:14,color:'#090909',fontWeight:'800'},version:{color:'#666',fontSize:10,textAlign:'center',marginTop:30},modalShade:{flex:1,backgroundColor:'rgba(0,0,0,0.82)',justifyContent:'flex-end'},modalCard:{backgroundColor:'#111',borderTopLeftRadius:22,borderTopRightRadius:22,borderWidth:1,borderColor:'#3B3322',padding:20,maxHeight:'92%'},modalHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:18},modalTitle:{fontSize:20,color:'#F5F2EA',fontWeight:'800'},fieldLabel:{fontSize:11,color:GOLD,fontWeight:'700',marginBottom:7},input:{backgroundColor:'#1C1C1C',borderRadius:10,borderWidth:1,borderColor:'#333',paddingHorizontal:12,paddingVertical:11,color:'#fff',fontSize:13},homeActions:{flexDirection:'row',gap:8,marginTop:14,marginBottom:26},homeActionCard:{flex:1,minHeight:116,borderWidth:1,borderColor:'#3B3322',borderRadius:14,backgroundColor:PANEL,padding:12,justifyContent:'space-between'},homeActionTitle:{fontSize:12,color:'#F5F2EA',fontWeight:'700',marginTop:8},homeActionCount:{fontSize:22,color:GOLD,fontWeight:'800'},homeActionSubtitle:{fontSize:9,color:MUTED},historyRow:{backgroundColor:PANEL,borderRadius:10,padding:10,marginBottom:8},ocrRow:{borderWidth:1,borderColor:'#302716',borderRadius:12,padding:12,marginBottom:12},feedbackCard:{backgroundColor:PANEL,padding:15,borderRadius:14,borderWidth:1,borderColor:'#292929',marginTop:10},feedbackMessage:{fontSize:13,color:'#E5E0D5',lineHeight:20,marginVertical:12},backButton:{flexDirection:'row',alignItems:'center',gap:7,marginBottom:8},projectCover:{width:'100%',height:210,borderRadius:14,marginBottom:16,backgroundColor:'#1C1C1C'},projectCoverEmpty:{alignItems:'center',justifyContent:'center',gap:10,borderWidth:1,borderColor:'#3B3322'},projectDescription:{color:'#E5E0D5',fontSize:13,lineHeight:20,marginBottom:16},projectInfo:{backgroundColor:PANEL,padding:14,borderRadius:12,marginBottom:12},projectInfoText:{color:'#E5E0D5',fontSize:12,lineHeight:19},projectGallery:{flexDirection:'row',flexWrap:'wrap',gap:10,marginBottom:18},projectMediaCard:{width:'48%',backgroundColor:PANEL,padding:8,borderRadius:12,marginBottom:4},projectMedia:{width:'100%',height:130,borderRadius:8,backgroundColor:'#080808'},plotStats:{flexDirection:'row',flexWrap:'wrap',gap:8,marginBottom:14},plotStat:{flexGrow:1,minWidth:'22%',backgroundColor:PANEL,padding:12,borderRadius:11,alignItems:'center'},plotStatValue:{color:GOLD,fontSize:18,fontWeight:'800'},plotCard:{flexDirection:'row',alignItems:'center',gap:10,backgroundColor:PANEL,padding:13,borderRadius:12,marginBottom:8,borderWidth:1,borderColor:'#292929'},projectListCover:{width:54,height:54,borderRadius:13,backgroundColor:'#302716'},mediaEditRow:{flexDirection:'row',alignItems:'center',gap:10,backgroundColor:PANEL,padding:9,borderRadius:10,marginBottom:8},mediaEditThumb:{width:46,height:46,borderRadius:8,backgroundColor:'#222'},localNotice:{fontSize:10,color:MUTED,textAlign:'center',marginTop:20}}
);
