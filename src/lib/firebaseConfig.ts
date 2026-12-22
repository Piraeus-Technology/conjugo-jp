// The leaderboard's own Firebase project. These values only say which project
// to talk to and ship inside every copy of the app; firestore.rules is what
// protects the data. While they are empty the leaderboard stays hidden.
export const firebaseConfig = {
  apiKey: 'AIzaSyA6tKnSPaj80XsGK4To8QPhB2FiC0Yehuo',
  authDomain: 'conjugo-jp.firebaseapp.com',
  projectId: 'conjugo-jp',
  appId: '1:228923520013:web:0f3f0c189c39b0e1b3d144',
};

export const isLeaderboardConfigured = firebaseConfig.apiKey !== '';
