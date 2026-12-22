// Firebase cloud-sync config (same project as GEPT practice: gept-practice,
// Spark free plan). apiKey is a public web config value; access is controlled
// by Firestore security rules restricted to the private sync documents.
// The sync CODE itself is never stored here; it comes from the
// URL fragment (#sync=<code>) / the homepage link.
window.ENGLISH_READING_SYNC_CONFIG = {
  projectId: 'gept-practice',
  apiKey: 'AIzaSyAwSru2RdnZOzFY7KkAt7WCGnnwP91zrK8'
};
