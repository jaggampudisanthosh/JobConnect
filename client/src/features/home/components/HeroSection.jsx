import { ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Badge, Button } from '../../../components/ui/index.js';

const SCORE_WEIGHTS = [
  { label: 'Mandatory Skills', points: 50, widthClass: 'w-1/2' },
  { label: 'Preferred Skills', points: 20, widthClass: 'w-1/5' },
  { label: 'Experience Match', points: 15, widthClass: 'w-[15%]' },
  { label: 'Education Criteria', points: 10, widthClass: 'w-[10%]' },
  { label: 'Location & Work Mode', points: 5, widthClass: 'w-[5%]' },
];

export function HeroSection() {
  return (
    <section className="relative overflow-hidden border-b border-dark/10 bg-gradient-to-b from-surface via-surface to-background pt-12 pb-16 sm:pt-16 sm:pb-20">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
        <div className="lg:col-span-7">
          <Badge variant="primary">
            <ShieldCheck className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            Hybrid Job Portal &amp; Recruitment Management System
          </Badge>

          <h1 className="mt-5 font-display text-4xl leading-tight font-extrabold tracking-tight text-dark sm:text-5xl">
            Your Career. Your Opportunities.{' '}
            <span className="text-primary">Your Future.</span>
          </h1>

          <p className="mt-5 max-w-2xl text-base leading-relaxed text-dark/75 sm:text-lg">
            JobConnect connects job seekers, verified employers, and transparent hiring workflows in
            one platform—powered by explainable rule-based matching, clear eligibility checks,
            and real-time application tracking.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3.5">
            <Button to="/jobs" size="lg">
              Explore Open Roles
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button to="/register/candidate" variant="outline" size="lg">
              Join as Candidate
            </Button>
            <Button to="/register/recruiter" variant="ghost" size="lg">
              Hire Talent
            </Button>
          </div>

          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2.5 text-xs font-medium text-dark/70 sm:text-sm">
            {[
              'Explainable 100-Point Matching',
              'Admin-Verified Companies',
              'Authorized Resume Privacy',
            ].map((item) => (
              <span key={item} className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                {item}
              </span>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-dark/10 bg-surface p-6 shadow-md">
            <div className="flex items-center justify-between border-b border-dark/10 pb-4">
              <div>
                <p className="text-xs font-semibold tracking-wider text-primary uppercase">
                  Transparent Scoring Model
                </p>
                <h2 className="mt-1 font-display text-lg font-bold text-dark">
                  Rule-Based Match Breakdown
                </h2>
              </div>
              <Badge variant="success">100 Pts Max</Badge>
            </div>

            <div className="mt-5 space-y-4">
              {SCORE_WEIGHTS.map((item) => (
                <div key={item.label}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-dark/85">{item.label}</span>
                    <span className="font-semibold text-dark">{item.points} pts</span>
                  </div>
                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-background">
                    <div className={`h-full rounded-full bg-primary ${item.widthClass}`} />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 rounded-xl bg-background p-3.5 text-xs leading-relaxed text-dark/75">
              Every match score is deterministic and explainable—showing matched skills, missing
              skill gaps, and eligibility reasons before you submit an application.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
