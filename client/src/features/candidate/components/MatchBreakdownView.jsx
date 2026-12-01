import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { Badge } from '../../../components/ui/index.js';

const ELIGIBILITY_BADGE_MAP = {
  eligible: { label: 'Eligible', variant: 'success' },
  partially_eligible: { label: 'Partially Eligible', variant: 'warning' },
  not_eligible: { label: 'Not Eligible', variant: 'danger' },
};

const CATEGORIES = [
  { key: 'mandatorySkills', label: 'Mandatory Skills', max: 50 },
  { key: 'preferredSkills', label: 'Preferred Skills', max: 20 },
  { key: 'experience', label: 'Experience', max: 15 },
  { key: 'education', label: 'Education', max: 10 },
  { key: 'locationWorkMode', label: 'Location / Work Mode', max: 5 },
];

export function MatchBreakdownView({
  totalScore = 0,
  breakdown = {},
  matchedMandatorySkills = [],
  missingMandatorySkills = [],
  matchedPreferredSkills = [],
  missingPreferredSkills = [],
  explanations = {},
  eligibility = null,
}) {
  const eligMeta =
    ELIGIBILITY_BADGE_MAP[eligibility?.status] ||
    (eligibility?.isEligible ? ELIGIBILITY_BADGE_MAP.eligible : ELIGIBILITY_BADGE_MAP.not_eligible);

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3">
        <div>
          <span className="text-[11px] font-semibold tracking-wide text-dark/65 uppercase">
            Rule-Based Match Score
          </span>
          <p className="font-display text-xl font-bold text-primary">{totalScore} / 100 pts</p>
        </div>
        {eligibility && (
          <Badge variant={eligMeta.variant}>
            {eligibility.isEligible ? (
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {eligMeta.label}
          </Badge>
        )}
      </div>

      <div className="space-y-2.5">
        {CATEGORIES.map(({ key, label, max }) => {
          const val = breakdown?.[key] ?? 0;
          const pct = Math.min(100, Math.round((val / max) * 100));
          return (
            <div key={key} className="space-y-1">
              <div className="flex items-center justify-between font-medium text-dark">
                <span>{label}</span>
                <span>
                  {val} / {max} pts
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-dark/10">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
              {explanations?.[key] && (
                <p className="flex items-start gap-1 text-[11px] text-dark/65">
                  <Info className="mt-0.5 h-3 w-3 shrink-0 text-dark/45" aria-hidden="true" />
                  <span>{explanations[key]}</span>
                </p>
              )}
            </div>
          );
        })}
      </div>

      {(matchedMandatorySkills.length > 0 ||
        missingMandatorySkills.length > 0 ||
        matchedPreferredSkills.length > 0 ||
        missingPreferredSkills.length > 0) && (
        <div className="grid gap-2.5 rounded-xl border border-dark/10 bg-background/50 p-3 sm:grid-cols-2">
          <div>
            <p className="font-semibold text-dark">Matched Skills</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {[...matchedMandatorySkills, ...matchedPreferredSkills].length === 0 ? (
                <span className="text-dark/55">None matched yet</span>
              ) : (
                <>
                  {matchedMandatorySkills.map((s) => (
                    <Badge key={`mm-${s}`} variant="success">
                      {s}
                    </Badge>
                  ))}
                  {matchedPreferredSkills.map((s) => (
                    <Badge key={`mp-${s}`} variant="primary">
                      {s}
                    </Badge>
                  ))}
                </>
              )}
            </div>
          </div>

          <div>
            <p className="font-semibold text-dark">Missing Skills</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {[...missingMandatorySkills, ...missingPreferredSkills].length === 0 ? (
                <span className="text-dark/55">No skill gaps for this role</span>
              ) : (
                <>
                  {missingMandatorySkills.map((s) => (
                    <Badge key={`xm-${s}`} variant="danger">
                      {s} (Req)
                    </Badge>
                  ))}
                  {missingPreferredSkills.map((s) => (
                    <Badge key={`xp-${s}`} variant="warning">
                      {s} (Pref)
                    </Badge>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {eligibility && !eligibility.isEligible && eligibility.warnings?.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
          <p className="font-semibold">Eligibility Warnings (Application Still Allowed)</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {eligibility.warnings.map((w) => (
              <li key={w.criterion}>{w.message}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
