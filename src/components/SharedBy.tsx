import { xProfile } from '../lib/share.ts';

// "Shared by: …"; an X handle links to the profile. `plain` for use inside a button.
export function SharedBy({ name, plain }: { name: string; plain?: boolean }) {
  const href = plain ? null : xProfile(name);
  return <>Shared by: {href ? <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-accent underline">{name}</a> : name}</>;
}
