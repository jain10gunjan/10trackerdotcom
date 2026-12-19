import { Suspense } from 'react';
import WelcomeOffer from '@/features/credits/components/WelcomeOffer';
export const metadata = {
  title: 'Choose how you want to start',
  description: 'Choose a plan or continue with free questions.',
  robots: { index: false, follow: false },
};

export default function WelcomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[70vh] flex items-center justify-center px-4 text-sm text-neutral-500">
          Taking you to the right place…
        </div>
      }
    >
      <WelcomeOffer />
    </Suspense>
  );
}
