import { Database } from 'lucide-react';

const AppLoadingScreen = ({ label = 'Loading...' }: { label?: string }) => {
  return (
    <div className="flex min-h-[100svh] items-center justify-center bg-background text-foreground">
      <div className="flex flex-col items-center gap-3.5">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm animate-pulse">
          <Database className="h-6 w-6" />
        </div>
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
      </div>
    </div>
  );
};

export default AppLoadingScreen;
