'use client';

import { shares as sharesApi } from '@/lib/api';
import React, { useState, useEffect } from 'react';
import { useTranslation } from '@/lib/i18n';
import { useToast } from '@/lib/toast';
import { useAuth } from '@/lib/auth';
import { domain as domainApi, roles as rolesApi, ous as ousApi } from '@/lib/api';
import { ShieldAlert, Save, X, Users } from 'lucide-react';
import OUCheckboxTree from '@/components/ou-checkbox-tree';
import type { OUNode } from '@/lib/types';


const flattenOusLocal = (nodes: any[], depth = 0): { dn: string; label: string }[] =>
    nodes.flatMap((n: any) => [
        { dn: n.dn as string, label: '\u00A0'.repeat(depth * 4) + (n.name as string) },
        ...flattenOusLocal(n.children || [], depth + 1),
    ]);

type Feedback = { message: string; failed: boolean } | null;

function SaveStatus({ feedback, busy }: { feedback: Feedback; busy: boolean }) {
    const { t } = useTranslation();
    return (
        <p role="status" aria-live="polite" aria-atomic="true"
            className={`min-w-0 text-sm font-medium [overflow-wrap:anywhere] ${busy ? 'text-accent' : feedback?.failed ? 'text-red-700' : 'text-emerald-700'}`}>
            {busy ? t('settings.saving') : feedback?.message}
        </p>
    );
}

export default function SettingsPage() {
    const { t } = useTranslation();
    const { showToast } = useToast();
    const { user } = useAuth();
    const isDomainAdmin = user?.groups?.includes('Domain Admins') ?? false;
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [policyStatus, setPolicyStatus] = useState<Feedback>(null);
    const [adminStatus, setAdminStatus] = useState<Feedback>(null);
    const [opStatus, setOpStatus] = useState<Feedback>(null);
    const [policyReady, setPolicyReady] = useState(false);
    const [opReady, setOpReady] = useState(false);

    const report = (setStatus: (value: Feedback) => void, message: string, failed = false) => {
        setStatus({ message, failed });
        showToast({ title: t(failed ? 'common.error' : 'common.success'), description: message,
            variant: failed ? 'error' : 'success', duration: failed ? 8000 : 5000 });
    };
    const [policy, setPolicy] = useState({
        complexity_enabled: true,
        store_plaintext: false,
        history_length: 24,
        min_pwd_length: 7,
        min_pwd_age_days: 1,
        max_pwd_age_days: 42,
        lockout_duration_mins: 30,
        lockout_threshold: 0,
        reset_lockout_after_mins: 30
    });

    const [opLoading, setOpLoading] = useState(true);
    const [opSaving, setOpSaving] = useState(false);
    const [opProfile, setOpProfile] = useState<any>({
        can_manage_users: false,
        can_manage_groups: false,
        can_manage_shares: false,
        can_view_dns: false,
        visible_groups_regex: '',
        visible_groups_list: []
    });
    const [opSelectedOus, setOpSelectedOus] = useState<string[]>([]);
    const [opShareList, setOpShareList] = useState<string[]>([]);
    const [opSelectedShares, setOpSelectedShares] = useState<string[]>([]);
    const [opTree, setOpTree] = useState<OUNode[]>([]);
    const [adminOu, setAdminOu] = useState('');
    const [shareGroupOu, setShareGroupOu] = useState('');
    const [adminProfile, setAdminProfile] = useState<Record<string, unknown> | null>(null);
    const [adminSaving, setAdminSaving] = useState(false);

    useEffect(() => {
        loadData();
        loadOperatorProfile();
        loadAdminProfile();
    }, []);

    const loadData = async () => {
        try {
            setLoading(true);
            const data = await domainApi.getPasswordPolicy();
            setPolicy(data);
            setPolicyReady(true);
        } catch (e: any) {
            report(setPolicyStatus, e.message || t('common.error'), true);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (saving || !policyReady) return;
        setSaving(true);
        setPolicyStatus(null);
        try {
            await domainApi.updatePasswordPolicy(policy);
            report(setPolicyStatus, t('settings.policySaved'));
        } catch (e: any) {
            report(setPolicyStatus, e.message || t('common.error'), true);
        } finally {
            setSaving(false);
        }
    };

    const loadOperatorProfile = async () => {
        try {
            setOpLoading(true);
            const [settings, tree] = await Promise.all([
                rolesApi.getSettings('Account Operators'),
                ousApi.tree(),
            ]);
            setOpProfile((prev: any) => ({ ...prev, ...(settings || {}) }));
            setOpSelectedOus(settings?.visible_ous || []);
            setOpSelectedShares(settings?.share_folders_grant || []);
            try { const sharesData = await sharesApi.list(); setOpShareList(sharesData.map((x: any) => x.name)); } catch {}
            setOpTree(tree || []);
            setOpReady(true);
        } catch (e: any) {
            report(setOpStatus, e.message || t('common.error'), true);
        } finally {
            setOpLoading(false);
        }
    };

    const handleOpSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (opSaving || !opReady) return;
        setOpSaving(true);
        setOpStatus(null);
        try {
            const payload = {
                visible_groups_regex: opProfile.visible_groups_regex || '^.*$',
                visible_groups_list: opProfile.visible_groups_list || [],
                can_view_dns: !!opProfile.can_view_dns,
                can_manage_users: !!opProfile.can_manage_users,
                can_manage_groups: !!opProfile.can_manage_groups,
                can_manage_shares: !!opProfile.can_manage_shares,
                visible_ous: opSelectedOus,
                share_folders_grant: opSelectedShares
            };
            await rolesApi.updateSettings('Account Operators', payload);
            report(setOpStatus, t('settings.opSaved'));
        } catch (e: any) {
            report(setOpStatus, e.message || t('common.error'), true);
        } finally {
            setOpSaving(false);
        }
    };

    const loadAdminProfile = async () => {
        try {
            const st = await rolesApi.getSettings('Domain Admins');
            setAdminProfile(st);
            setAdminOu(st?.default_create_ou || '');
            setShareGroupOu(st?.default_share_group_ou || '');
        } catch (e: any) {
            report(setAdminStatus, e.message || t('common.error'), true);
        }
    };

    const handleAdminSave = async () => {
        if (!adminProfile || !isDomainAdmin || adminSaving) return;
        setAdminStatus(null);
        setAdminSaving(true);
        try {
            await rolesApi.updateSettings('Domain Admins', {
                ...adminProfile,
                default_create_ou: adminOu,
                default_share_group_ou: shareGroupOu,
            });
            report(setAdminStatus, t('settings.defaultOuSaved'));
        } catch (e: any) {
            report(setAdminStatus, e.message || t('common.error'), true);
        } finally {
            setAdminSaving(false);
        }
    };

    if (!isDomainAdmin) {
        return (
            <div className="animate-fade-in max-w-4xl flex items-center justify-center py-24">
                <div className="p-6 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
                    <ShieldAlert size={16} />
                    <span>{t('auth.notAuthorized')}</span>
                </div>
            </div>
        );
    }

    if (loading) {
        return (
            <div className="animate-fade-in space-y-4">
                <div className="h-8 w-48 bg-surface rounded-lg animate-pulse"></div>
                <div className="h-64 bg-surface rounded-2xl animate-pulse"></div>
            </div>
        );
    }

    return (
        <div className="animate-fade-in max-w-4xl">
            <div className="mb-6">
                <h1 className="text-xl font-bold font-heading text-accent">{(t as any)('settings.title') || 'Global Settings'}</h1>
                <p className="text-sm text-accent/60 mt-1">{t('settings.subtitle')}</p>
            </div>



            <form onChangeCapture={() => setPolicyStatus(null)} aria-busy={saving} onSubmit={handleSave} className="bg-white rounded-2xl border border-border/40 shadow-card overflow-hidden">
                <fieldset disabled={saving} className="min-w-0">
                <div className="p-6 border-b border-border/20">
                    <div className="flex items-center gap-2.5 mb-1">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                            <ShieldAlert size={16} className="text-primary-dark" />
                        </div>
                        <h2 className="text-lg font-semibold text-accent">{(t as any)('settings.passwordPolicy') || 'Password Policies'}</h2>
                    </div>
                </div>

                <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
                    {/* Complexity */}
                    <div className="flex items-center justify-between col-span-1 md:col-span-2 p-4 bg-surface/30 rounded-xl border border-border/40">
                        <div>
                            <p className="font-medium text-sm text-accent">{(t as any)('settings.complexity') || 'Require Password Complexity'}</p>
                            <p className="text-xs text-accent/50 mt-1">{t('settings.complexitySubtitle')}</p>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer">
                            <input type="checkbox" className="sr-only peer" checked={policy.complexity_enabled}
                                onChange={(e) => setPolicy({ ...policy, complexity_enabled: e.target.checked })} />
                            <div className="w-11 h-6 bg-surface peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-border/40 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary shadow-sm border border-border/40"></div>
                        </label>
                    </div>

                    {/* Min Length */}
                    <div>
                        <label className="block text-xs font-medium text-accent/60 mb-2">{(t as any)('settings.minPwdLength') || 'Minimum Password Length'}</label>
                        <input type="number" min="0" max="14" value={policy.min_pwd_length}
                            onChange={(e) => setPolicy({ ...policy, min_pwd_length: parseInt(e.target.value) || 0 })}
                            className="w-full px-4 py-2.5 border border-border/40 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20" />
                    </div>

                    {/* History */}
                    <div>
                        <label className="block text-xs font-medium text-accent/60 mb-2">{(t as any)('settings.historyLength') || 'Password History Length'}</label>
                        <input type="number" min="0" max="24" value={policy.history_length}
                            onChange={(e) => setPolicy({ ...policy, history_length: parseInt(e.target.value) || 0 })}
                            className="w-full px-4 py-2.5 border border-border/40 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20" />
                    </div>

                    {/* Min Age */}
                    <div>
                        <label className="block text-xs font-medium text-accent/60 mb-2">{(t as any)('settings.minPwdAge') || 'Minimum Password Age (Days)'}</label>
                        <input type="number" min="0" max="998" value={policy.min_pwd_age_days}
                            onChange={(e) => setPolicy({ ...policy, min_pwd_age_days: parseInt(e.target.value) || 0 })}
                            className="w-full px-4 py-2.5 border border-border/40 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20" />
                    </div>

                    {/* Max Age */}
                    <div>
                        <label className="block text-xs font-medium text-accent/60 mb-2">{(t as any)('settings.maxPwdAge') || 'Maximum Password Age (Days)'}</label>
                        <input type="number" min="0" max="999" value={policy.max_pwd_age_days}
                            onChange={(e) => setPolicy({ ...policy, max_pwd_age_days: parseInt(e.target.value) || 0 })}
                            className="w-full px-4 py-2.5 border border-border/40 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20" />
                    </div>

                    <div className="col-span-1 md:col-span-2 border-t border-border/20 pt-6 mt-2">
                        <h3 className="text-sm font-semibold text-accent mb-4">Account Lockout Policy</h3>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            {/* Lockout Threshold */}
                            <div>
                                <label className="block text-xs font-medium text-accent/60 mb-2">{(t as any)('settings.lockoutThreshold') || 'Lockout Threshold'}</label>
                                <input type="number" min="0" max="999" value={policy.lockout_threshold}
                                    onChange={(e) => setPolicy({ ...policy, lockout_threshold: parseInt(e.target.value) || 0 })}
                                    className="w-full px-4 py-2.5 border border-border/40 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20" />
                                <p className="text-[10px] text-accent/40 mt-1">{t('settings.neverLockout')}</p>
                            </div>

                            {/* Lockout Duration */}
                            <div>
                                <label className="block text-xs font-medium text-accent/60 mb-2">{(t as any)('settings.lockoutDuration') || 'Lockout Duration (Mins)'}</label>
                                <input type="number" min="0" max="99999" value={policy.lockout_duration_mins}
                                    onChange={(e) => setPolicy({ ...policy, lockout_duration_mins: parseInt(e.target.value) || 0 })}
                                    className="w-full px-4 py-2.5 border border-border/40 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20" />
                            </div>

                            {/* Reset after */}
                            <div>
                                <label className="block text-xs font-medium text-accent/60 mb-2">{(t as any)('settings.resetLockout') || 'Reset Lockout After (Mins)'}</label>
                                <input type="number" min="0" max="99999" value={policy.reset_lockout_after_mins}
                                    onChange={(e) => setPolicy({ ...policy, reset_lockout_after_mins: parseInt(e.target.value) || 0 })}
                                    className="w-full px-4 py-2.5 border border-border/40 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20" />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="px-6 py-4 bg-surface/20 border-t border-border/20 flex flex-wrap items-center justify-between gap-3">
                    <SaveStatus feedback={policyStatus} busy={saving} />
                    <button type="submit" disabled={saving || !policyReady}
                        className="flex items-center gap-2 px-6 py-2.5 bg-accent text-white rounded-xl text-sm font-semibold hover:bg-accent-light active:scale-95 disabled:opacity-50 transition-all shadow-sm">
                        <Save size={16} /> {saving ? t('settings.saving') : t('common.save')}
                    </button>
                </div>
                </fieldset>
            </form>



            <form onChangeCapture={() => setAdminStatus(null)} aria-busy={adminSaving} onSubmit={(e) => { e.preventDefault(); handleAdminSave(); }} className="bg-white rounded-2xl border border-border/40 shadow-card overflow-hidden mt-8">
                <fieldset disabled={adminSaving} className="min-w-0">
                <div className="p-6 border-b border-border/20">
                    <div className="flex items-center gap-2.5 mb-1">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                            <Users size={16} className="text-primary-dark" />
                        </div>
                        <h2 id="user-ou-title" className="text-lg font-semibold text-accent">{(t as any)('settings.defaultOuTitle') || 'OU padrão para novos usuários'}</h2>
                    </div>
                    <p className="text-xs text-accent/50">{(t as any)('settings.defaultOuSubtitle') || 'Define onde usuários criados sem OU explícita serão colocados (perfil Domain Admins).'}</p>
                </div>
                <div className="p-6">
                    <select aria-labelledby="user-ou-title" value={adminOu} onChange={(e) => setAdminOu(e.target.value)}
                        className="w-full px-3 py-2.5 border border-border/40 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 bg-white">
                        <option value="">{(t as any)('settings.defaultOuNone') || 'Sem padrão (pasta Users do domínio)'}</option>
                        {flattenOusLocal(opTree).map((o) => (
                            <option key={o.dn} value={o.dn}>{o.label}</option>
                        ))}
                    </select>
                    <label htmlFor="share-group-ou" className="block mt-6 text-lg font-semibold text-accent">
                        {t('settings.shareGroupOuTitle')}
                    </label>
                    <p className="mt-1 mb-3 text-xs text-accent/60">{t('settings.shareGroupOuHint')}</p>
                    <select id="share-group-ou" value={shareGroupOu} onChange={(e) => setShareGroupOu(e.target.value)}
                        className="w-full px-3 py-2.5 border border-border/40 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 bg-white">
                        <option value="">{(t as any)('settings.defaultOuNone') || 'Sem padrão (pasta Users do domínio)'}</option>
                        {flattenOusLocal(opTree).map((o) => (
                            <option key={o.dn} value={o.dn}>{o.label}</option>
                        ))}
                    </select>
                    <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
                        <SaveStatus feedback={adminStatus} busy={adminSaving} />
                        <button type="submit" disabled={adminSaving || !adminProfile || !isDomainAdmin}
                            className="flex items-center gap-2 px-6 py-2.5 bg-accent text-white rounded-xl text-sm font-semibold hover:bg-accent-light active:scale-95 disabled:opacity-50 transition-all shadow-sm">
                            <Save size={16} /> {adminSaving ? t('settings.saving') : ((t as any)('settings.defaultOuSave') || 'Salvar OU padrão')}
                        </button>
                    </div>
                </div>
                </fieldset>
            </form>

            <form onChangeCapture={() => setOpStatus(null)} aria-busy={opSaving} onSubmit={handleOpSave} className="bg-white rounded-2xl border border-border/40 shadow-card overflow-hidden mt-8">
                <fieldset disabled={opSaving} className="min-w-0">
                <div className="p-6 border-b border-border/20">
                    <div className="flex items-center gap-2.5 mb-1">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                            <Users size={16} className="text-primary-dark" />
                        </div>
                        <h2 className="text-lg font-semibold text-accent">{(t as any)('settings.operatorProfile') || 'Perfil do Account Operators'}</h2>
                    </div>
                </div>

                <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="flex items-center justify-between p-4 bg-surface/30 rounded-xl border border-border/40">
                        <div>
                            <p className="font-medium text-sm text-accent">{(t as any)('settings.opManageUsers') || 'Gerenciar usuários'}</p>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer">
                            <input type="checkbox" className="sr-only peer" checked={!!opProfile.can_manage_users}
                                disabled={opLoading}
                                onChange={(e) => setOpProfile({ ...opProfile, can_manage_users: e.target.checked })} />
                            <div className="w-11 h-6 bg-surface peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-border/40 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary shadow-sm border border-border/40"></div>
                        </label>
                    </div>

                    <div className="flex items-center justify-between p-4 bg-surface/30 rounded-xl border border-border/40">
                        <div>
                            <p className="font-medium text-sm text-accent">{(t as any)('settings.opManageGroups') || 'Gerenciar grupos'}</p>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer">
                            <input type="checkbox" className="sr-only peer" checked={!!opProfile.can_manage_groups}
                                disabled={opLoading}
                                onChange={(e) => setOpProfile({ ...opProfile, can_manage_groups: e.target.checked })} />
                            <div className="w-11 h-6 bg-surface peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-border/40 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary shadow-sm border border-border/40"></div>
                        </label>
                    </div>

                    <div className="flex items-center justify-between p-4 bg-surface/30 rounded-xl border border-border/40">
                        <div>
                            <p className="font-medium text-sm text-accent">{(t as any)('settings.opManageShares') || 'Gerenciar compartilhamentos'}</p>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer">
                            <input type="checkbox" className="sr-only peer" checked={!!opProfile.can_manage_shares}
                                disabled={opLoading}
                                onChange={(e) => setOpProfile({ ...opProfile, can_manage_shares: e.target.checked })} />
                            <div className="w-11 h-6 bg-surface peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-border/40 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary shadow-sm border border-border/40"></div>
                        </label>
                    </div>

                    <div className="flex items-center justify-between p-4 bg-surface/30 rounded-xl border border-border/40">
                        <div>
                            <p className="font-medium text-sm text-accent">{(t as any)('settings.opViewDns') || 'Visualizar DNS'}</p>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer">
                            <input type="checkbox" className="sr-only peer" checked={!!opProfile.can_view_dns}
                                disabled={opLoading}
                                onChange={(e) => setOpProfile({ ...opProfile, can_view_dns: e.target.checked })} />
                            <div className="w-11 h-6 bg-surface peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-border/40 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary shadow-sm border border-border/40"></div>
                        </label>
                    </div>

                    <div className="col-span-1 md:col-span-2 space-y-2">
                        <p className="font-medium text-sm text-accent">{(t as any)('settings.opVisibleOus') || 'OUs visíveis'}</p>
                        {opLoading ? (
                            <div className="flex items-center justify-center py-8 rounded-xl border border-border/40">
                                <div className="w-5 h-5 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                            </div>
                        ) : (
                            <>
                                <OUCheckboxTree
                                    tree={opTree}
                                    selected={opSelectedOus}
                                    onChange={ous => { setOpStatus(null); setOpSelectedOus(ous); }}
                                />
                                <p className="text-xs text-accent/50">{(t as any)('settings.opVisibleOusHint') || 'Sem seleção, o operador visualiza todas as OUs.'}</p>
                            </>
                        )}
                    </div>

                    <div className="col-span-1 md:col-span-2 space-y-2">
                        <p className="font-medium text-sm text-accent">{(t as any)('settings.opShareFoldersGrant') || 'Subpastas permitidas (compartilhamentos)'}</p>
                        {opLoading ? (
                            <div className="flex items-center justify-center py-8 rounded-xl border border-border/40">
                                <div className="w-5 h-5 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                            </div>
                        ) : (
                            <>
                                {opShareList.length === 0 && (
                                    <p className="text-xs text-accent/50">{(t as any)('shares.noData') || 'Nenhum compartilhamento.'}</p>
                                )}
                                {opShareList.map((shareName) => (
                                    <label key={shareName} className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border/30 hover:bg-surface/40 cursor-pointer">
                                        <input type="checkbox" className="accent-[#0ABF16]"
                                            checked={opSelectedShares.includes(shareName)}
                                            onChange={(e) => setOpSelectedShares(e.target.checked
                                                ? [...opSelectedShares, shareName]
                                                : opSelectedShares.filter((x) => x !== shareName))} />
                                        <span className="text-sm text-accent">{shareName}</span>
                                    </label>
                                ))}
                                <p className="text-xs text-accent/50">{(t as any)('settings.opShareFoldersGrantHint') || 'Compartilhamentos em que o operador pode criar/excluir subpastas de nível 1.'}</p>
                            </>
                        )}
                    </div>
                </div>

                <div className="px-6 py-4 bg-surface/20 border-t border-border/20 flex flex-wrap items-center justify-between gap-3">
                    <SaveStatus feedback={opStatus} busy={opSaving} />
                    <button type="submit" disabled={opSaving || opLoading || !opReady}
                        className="flex items-center gap-2 px-6 py-2.5 bg-accent text-white rounded-xl text-sm font-semibold hover:bg-accent-light active:scale-95 disabled:opacity-50 transition-all shadow-sm">
                        <Save size={16} /> {opSaving ? t('settings.saving') : (t as any)('settings.opSave') || 'Salvar perfil'}
                    </button>
                </div>
                </fieldset>
            </form>
        </div>
    );
}