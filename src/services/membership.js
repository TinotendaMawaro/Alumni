// Numbers are issued by the database when a payment becomes paid
// (assign_membership in supabase/security.sql).
// Membership numbers are shown as SCH0001, SCH0002, … (prefix + 4+ digits).
export const MEMBERSHIP_PREFIX = 'SCH';
export const formatMembershipCode = (n) => `${MEMBERSHIP_PREFIX}${String(n).padStart(4, '0')}`;

/** Convert a stored code in the old style (e.g. "SHT-0001") to the current one. */
export const normaliseMembershipCode = (code) => {
  if (!code) return code;
  const m = /^(?:SHT|SCH)-?(\d+)$/i.exec(String(code).trim());
  return m ? formatMembershipCode(Number(m[1])) : code;
};
