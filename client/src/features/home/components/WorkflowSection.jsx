import { ArrowRight, Building2, ShieldAlert, UserCheck } from 'lucide-react';
import { Badge, Button } from '../../../components/ui/index.js';

const CANDIDATE_STEPS = [
  'Create a structured profile with education, skills, projects, and experience.',
  'Upload your resume privately—accessible only for jobs you apply to.',
  'Inspect rule-based match scores, skill gaps, and eligibility warnings.',
  'Track application timelines and scheduled interview slots in real time.',
];

const RECRUITER_STEPS = [
  'Set up your company profile and draft openings while verification is pending.',
  'Go live automatically once Admin approves your company verification.',
  'Review applicants sorted by match score, eligibility status, and authorized resumes.',
  'Shortlist candidates, schedule fixed interview slots, and view pipeline analytics.',
];

export function WorkflowSection() {
  return (
    <section className="border-t border-dark/10 bg-surface py-16 lg:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold tracking-wider text-primary uppercase">
            How JobConnect Works
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-dark">
            Dedicated workflows for every role
          </h2>
        </div>

        <div className="mt-12 grid gap-8 lg:grid-cols-2">
          <div className="flex flex-col justify-between rounded-2xl border border-dark/10 bg-background/60 p-7 sm:p-8">
            <div>
              <Badge variant="primary">
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                For Candidates
              </Badge>
              <h3 className="mt-3 font-display text-2xl font-bold text-dark">
                Apply with confidence and clarity
              </h3>
              <ul className="mt-5 space-y-3 text-sm leading-relaxed text-dark/80">
                {CANDIDATE_STEPS.map((step, index) => (
                  <li key={step} className="flex items-start gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-surface">
                      {index + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 flex flex-wrap gap-3">
              <Button to="/register/candidate">
                Register as Candidate
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button to="/candidate/dashboard" variant="outline">
                Preview Candidate Portal
              </Button>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-dark/10 bg-background/60 p-7 sm:p-8">
            <div>
              <Badge variant="success">
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                For Recruiters
              </Badge>
              <h3 className="mt-3 font-display text-2xl font-bold text-dark">
                Streamline screening and interviews
              </h3>
              <ul className="mt-5 space-y-3 text-sm leading-relaxed text-dark/80">
                {RECRUITER_STEPS.map((step, index) => (
                  <li key={step} className="flex items-start gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-dark text-xs font-bold text-surface">
                      {index + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 flex flex-wrap gap-3">
              <Button to="/register/recruiter" variant="secondary">
                Register as Recruiter
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button to="/recruiter/dashboard" variant="outline">
                Preview Recruiter Portal
              </Button>
            </div>
          </div>
        </div>

        {/* Governance CTA Strip */}
        <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-2xl border border-primary/20 bg-gradient-to-r from-dark to-dark/95 p-6 text-surface sm:flex-row sm:items-center sm:p-8">
          <div className="flex items-start gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/25 text-surface">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-display text-lg font-bold">
                Platform Integrity &amp; Admin Governance
              </h3>
              <p className="mt-1 max-w-2xl text-sm text-surface/75">
                Admin verification protects candidates from unverified listings. Admin accounts are
                strictly provisioned internally—never publicly registered.
              </p>
            </div>
          </div>
          <Button to="/login" variant="outline" className="shrink-0 border-surface/25 bg-surface/10 text-surface hover:border-surface/50 hover:bg-surface/20 hover:text-surface">
            Sign In
          </Button>
        </div>
      </div>
    </section>
  );
}
