import { useLocation, Link } from "react-router-dom";
import { useEffect } from "react";
import { ArrowLeft, FileQuestion } from "lucide-react";
import AppBackground from "@/components/app-background";
import { MagneticButton, VelocityTilt } from "@/components/motion";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="relative flex min-h-[100svh] items-center justify-center overflow-hidden bg-background p-4">
      <AppBackground className="absolute inset-0" />
      <VelocityTilt maxTilt={5} className="surface-panel relative z-10 w-full max-w-md p-8 text-center shadow-2xl">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary border border-primary/15">
          <FileQuestion className="h-7 w-7" />
        </div>
        <h1 className="text-5xl font-bold tracking-tight text-foreground">404</h1>
        <p className="mt-2 text-base text-muted-foreground">Oops! The page you're looking for could not be found.</p>
        <div className="mt-6 flex justify-center">
          <MagneticButton asChild size="lg">
            <Link to="/">
              <ArrowLeft className="h-4 w-4" />
              Return to Home
            </Link>
          </MagneticButton>
        </div>
      </VelocityTilt>
    </div>
  );
};

export default NotFound;
