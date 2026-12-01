import { ArrowRight, Building2, Lock, UserCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AlertBanner, Button, Card, CardContent } from '../../../components/ui/index.js';
import { AuthShell } from '../components/AuthShell.jsx';

export function RegisterPage() {
  return (
    <AuthShell
      badge="Create Account"
      title="Choose your JobConnect role"
      subtitle="Select how you plan to use JobConnect. Each role receives its own dedicated dashboard and workflow."
      footer={
        <p>
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-primary hover:underline">
            Sign in here
          </Link>
        </p>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Card hover className="border-primary/20">
          <CardContent className="flex h-full flex-col justify-between p-5">
            <div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <UserCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2 className="mt-4 font-display text-lg font-bold text-dark">Candidate</h2>
              <p className="mt-1.5 text-sm text-dark/70">
                Build your profile, check eligibility and skill scores, upload your resume, and
                track applications.
              </p>
            </div>
            <Button to="/register/candidate" className="mt-5 w-full">
              Candidate Signup
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </CardContent>
        </Card>

        <Card hover>
          <CardContent className="flex h-full flex-col justify-between p-5">
            <div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-success/10 text-success">
                <Building2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2 className="mt-4 font-display text-lg font-bold text-dark">Recruiter</h2>
              <p className="mt-1.5 text-sm text-dark/70">
                Set up your company profile, create job openings, review applicants, and schedule
                interviews.
              </p>
            </div>
            <Button to="/register/recruiter" variant="secondary" className="mt-5 w-full">
              Recruiter Signup
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </CardContent>
        </Card>
      </div>

      <AlertBanner variant="info" title="Admin Registration Policy" className="mt-5">
        <span className="inline-flex items-center gap-1.5">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Public Admin registration is permanently disabled for security. Admin accounts are
          provisioned via server CLI only.
        </span>
      </AlertBanner>
    </AuthShell>
  );
}
