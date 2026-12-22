// The leaderboard's own Firebase project. These values only say which project
// to talk to and ship inside every copy of the app; firestore.rules is what
// protects the data. While they are empty the leaderboard stays hidden.
export const firebaseConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  appId: '',
};

export const isLeaderboardConfigured = firebaseConfig.apiKey !== '';
