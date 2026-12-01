import {
  BellRing,
  CalendarClock,
  CheckSquare,
  FileLock2,
  GitCompareArrows,
  Layers,
} from 'lucide-react';
import { Badge, Card, CardContent } from '../../../components/ui/index.js';

const CORE_FEATURES = [
  {
    icon: GitCompareArrows,
    badge: 'Matching Engine',
    title: 'Explainable Rule-Based Matching',
    description:
      'Transparent 100-point scoring comparing candidate profiles with mandatory skills, preferred skills, experience, education, and work arrangement.',
  },
  {
    icon: CheckSquare,
    badge: 'Pre-Apply Clarity',
    title: 'Eligibility Checker & Warnings',
    description:
      'Candidates receive clear explanations when criteria are unmet before applying, while still retaining the ability to submit applications.',
  },
  {
    icon: Layers,
    badge: 'Career Insights',
    title: 'Skill Gap Analysis & Learning',
    description:
      'Pinpoints missing mandatory and preferred skills on every role and connects gaps to structured learning resources.',
  },
  {
    icon: FileLock2,
    badge: 'Trust & Privacy',
    title: 'Verified Companies & Resume Security',
    description:
      'Jobs go live only after Admin company verification, and resumes remain restricted strictly to recruiters of jobs you apply to.',
  },
  {
    icon: CalendarClock,
    badge: 'Hiring Pipeline',
    title: 'Application Timeline & Interviews',
    description:
      'Track every stage from submission to shortlist and review fixed interview slots with date, duration, and meeting details.',
  },
  {
    icon: BellRing,
    badge: 'Instant Updates',
    title: 'Real-Time & Email Notifications',
    description:
      'Persistent Socket.IO in-app notifications paired with email alerts keep candidates and recruiters synchronized on key milestones.',
  },
];

export function FeaturesSection() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-semibold tracking-wider text-primary uppercase">
          Built for Real-World Hiring
        </p>
        <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-dark sm:text-4xl">
          Everything needed from discovery to interview
        </h2>
        <p className="mt-3 text-base text-dark/70">
          Designed with clear rules, role separation, and end-to-end recruitment visibility.
        </p>
      </div>

      <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {CORE_FEATURES.map((feature) => {
          const Icon = feature.icon;
          return (
            <Card key={feature.title} hover>
              <CardContent className="flex h-full flex-col">
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <Badge variant="neutral">{feature.badge}</Badge>
                </div>
                <h3 className="mt-4 font-display text-lg font-bold text-dark">{feature.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-dark/70">{feature.description}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
