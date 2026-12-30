import type { Group } from './types';

export function membershipRows(groups: Group[], memberOf: string[]) {
    const direct = new Set(memberOf.map(dn => dn.toLowerCase()));
    const names = new Map<string, number>();
    for (const { name } of groups) {
        const key = name.toLowerCase();
        names.set(key, (names.get(key) || 0) + 1);
    }
    return groups.map(({ dn, name }) => ({
        dn, name, member: direct.has(dn.toLowerCase()),
        ambiguous: names.get(name.toLowerCase()) !== 1,
    })).sort((a, b) => Number(b.member) - Number(a.member) || a.name.localeCompare(b.name));
}

export type MembershipRow = ReturnType<typeof membershipRows>[number];

export function membershipChanges(rows: MembershipRow[], selected: Set<string>) {
    return rows.filter(row => !row.ambiguous && row.member !== selected.has(row.dn));
}
