import { Link } from 'wouter';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AlertCircle, ArrowLeft, LogIn } from 'lucide-react';
import { Wordmark } from '@/components/shell';

export default function NotFound() {
  return (
    <div className="min-h-[80dvh] w-full flex flex-col items-center justify-center bg-background px-4 py-12" data-testid="view-not-found">
      <div className="mb-8">
        <Wordmark />
      </div>
      <Card className="w-full max-w-md border shadow-sm">
        <CardContent className="pt-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground" data-testid="heading-not-found">
            404 · Page Not Found
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The FleetWala page you requested does not exist or may have moved. Return to the job marketplace or sign in to your account.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <Link href="/">
              <Button size="sm" className="gap-1.5 text-xs font-semibold" data-testid="link-not-found-home">
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Find Jobs
              </Button>
            </Link>
            <Link href="/login">
              <Button variant="outline" size="sm" className="gap-1.5 text-xs font-semibold" data-testid="link-not-found-login">
                <LogIn className="h-3.5 w-3.5" />
                Sign in
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
