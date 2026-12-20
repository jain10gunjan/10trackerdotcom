export const metadata = {
  title: 'Practice Leaderboard',
  description:
    'See overall and exam-wise practice and mock test rankings on 10Tracker.',
  alternates: { canonical: '/leaderboard' },
  openGraph: {
    title: 'Practice Leaderboard | 10Tracker',
    description:
      'Overall and exam-wise practice rankings by questions correct, accuracy, and questions attempted.',
    url: '/leaderboard',
    type: 'website',
  },
};

export default function LeaderboardLayout({ children }) {
  return children;
}
