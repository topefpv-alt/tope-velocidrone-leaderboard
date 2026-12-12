// Roles a member can hold, several at once.
export const ROLES = [
  { id: 'pilot', label: 'Pilot', hint: 'Races and signs up for races' },
  { id: 'race_manager', label: 'Race manager', hint: 'Creates and runs races, enters results' },
  { id: 'team_manager', label: 'Team manager', hint: 'Invites pilots to their team and signs them up' },
  { id: 'admin', label: 'Admin', hint: 'Everything, including approvals and roles' },
];
export const hasRole = (p, r) => Array.isArray(p?.roles) && p.roles.includes(r);
export function RoleBadges({ profile }) {
  return ROLES.filter((r) => r.id !== 'pilot' && hasRole(profile, r.id)).map((r) => <span key={r.id} className="badge admin">{r.label}</span>);
}
