const apiBaseMeta = document.querySelector('meta[name="uwd-api-base"]');
const rawApiBase = (apiBaseMeta?.getAttribute('content') || '').trim().replace(/\/+$/, '');

export const CONFIG = Object.freeze({
  appName: '全球梦境联盟档案库站点',
  shortName: '全球梦境联盟',
  code: 'UWD',
  apiBase: rawApiBase,
  healthTimeoutMs: 2600,
  requestTimeoutMs: 12000,
  sessionFlagKey: 'uwd.session.active.v1',
  localSessionKey: 'uwd.local.session.v1',
  visitorIdKey: 'uwd.visitor.id.v1',
  localDbKey: 'uwd.local.archive.v1',
  seedUrl: './assets/data/seed.json',
  archiveUrl: 'https://submit.uwdstation.ccwu.cc/archive',
  // These hashes only power the offline/static demo. Real deployments
  // authenticate against the Node API; credentials never reach the browser
  // in server mode. Add or replace local demo accounts here.
  localAdmins: [
    {
      username: '人类',
      alias: '人类',
      hash: 'd31830f61d46ed385fbd12e8ad4ebce63fb2a84a911ff3a6529788567675899a',
    },
    {
      username: '永恒',
      alias: '永恒',
      hash: 'e28f0c64c902e67b4f7581ae2dd6009880720d60b3cf6feba1bc0c4e3e3c0aa7',
    },
    {
      username: '生命',
      alias: '生命',
      hash: 'c9511b2e63a31833455edc26abe259464059c5c31c136af78b4188eac3c4a6da',
    },
    {
      username: '审判',
      alias: '审判',
      hash: '8b88121e37b8063255dc9bd318595f7edae5761cfe30db7570f2178d0cf038c3',
    },
    {
      username: '星河',
      alias: '星河',
      hash: 'aa6b5089bfad66b79c1aef4234a4a8a564901732209ceb0309a64790b18cec9c',
    },
    {
      username: '博学',
      alias: '博学',
      hash: '99c8bb7da25b788ae2d38f4c243f725c91867e2fdecd5b189024aa009b18d94f',
    },
    {
      username: '诡计',
      alias: '诡计',
      hash: '0bbedf665fedcf21f0d62db600dc0e3b3bb0e396cc05e911a18e3de02a96df80',
    },
    {
      username: '战争',
      alias: '战争',
      hash: '2b6e26ffb1d3dd884dc3cf9c3fef01a642136fa0dad7bbba611ae524003a862b',
    },
  ],
  localAdminSalt: 'uwd-local::',
  maxTitle: 80,
  maxSummary: 320,
  maxBody: 20000,
  maxAdminBody: 40000,
  transitionMinimumMs: 900,
});

export const CLASSIFICATION_CLASS = {
  公开: 'cls-public',
  内部: 'cls-internal',
  机密: 'cls-secret',
  绝密: 'cls-topsecret',
};

export const STATUS_LABEL = {
  published: '已归档',
  pending: '审核中',
  rejected: '未通过',
};

export const CATEGORY_FALLBACK = {
  intro: { id: 'intro', code: '01', title: '基本简介', en: 'THE ALLIANCE' },
  history: { id: 'history', code: '02', title: '全球宏观历史', en: 'MACROHISTORY' },
  committees: { id: 'committees', code: '03', title: '下属委员会', en: 'COMMITTEES' },
  agents: { id: 'agents', code: '04', title: '代行者名录', en: 'EXECUTORS' },
  organizations: { id: 'organizations', code: '05', title: '相关组织', en: 'AFFILIATES' },
  artifacts: { id: 'artifacts', code: '06', title: '梦境产物', en: 'DREAM ARTIFACTS' },
  visitor: { id: 'visitor', code: '07', title: '访客记述', en: 'OUTSIDER RECORDS' },
  gods: { id: 'gods', code: '08', title: '神明', en: 'DEITIES' },
  emergency: { id: 'emergency', code: '09', title: '应急档案', en: 'EMERGENCY ARCHIVES' },
  military: { id: 'military', code: '10', title: '军事基地', en: 'MILITARY INSTALLATIONS' },
};
