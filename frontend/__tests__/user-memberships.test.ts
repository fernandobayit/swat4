import { membershipRows, membershipChanges } from '../src/lib/user-memberships';

const group = (name: string, ou = 'Teams') => ({name, dn: `CN=${name},OU=${ou}`, members: [], member_count: 0});
const a = group('A');
const b = group('B');
const rows = membershipRows([a, b], [b.dn.toLowerCase(), 'CN=Hidden,OU=X']);

test('current memberships appear first, with case-insensitive DN matching', () => {
    expect(rows.map(r => [r.name, r.member])).toEqual([['B', true], ['A', false]]);
});
test('unchanged and hidden groups generate no requests', () => {
    expect(membershipChanges(rows, new Set([b.dn]))).toEqual([]);
});
test('switching groups sends only the removal and addition', () => {
    expect(membershipChanges(rows, new Set([a.dn])).map(r => [r.name, r.member])).toEqual([['B', true], ['A', false]]);
});
test('ambiguous group names cannot be modified by name', () => {
    const duplicates = membershipRows([a, group('a', 'Other')], [a.dn]);
    expect(membershipChanges(duplicates, new Set<string>())).toEqual([]);
});
