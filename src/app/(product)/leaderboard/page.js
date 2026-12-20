import { Suspense } from 'react';
import PracticeLeaderboardPage from '@/features/leaderboard/components/PracticeLeaderboardPage';

export default function LeaderboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-neutral-50 pt-24 text-center text-sm text-neutral-500">
          Loading leaderboard…
        </div>
      }
    >
      <PracticeLeaderboardPage />
    </Suspense>
  );
}
