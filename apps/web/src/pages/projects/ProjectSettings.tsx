import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ProjectStatus, ProjectVisibility } from '@grids/schema';
import {
  confirmDialog,
  Button,
  ErrorNotice,
  Input,
  SectionHead,
  Textarea,
  useToast,
} from '@grids/ui';
import { Archive, ArchiveRestore } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api';
import { useProject } from './context';
import {
  ChoiceSelect,
  ColourPicker,
  ExplorerLayoutFields,
  RefreshFields,
  ReportingFields,
  Section,
  SettingRow,
  IconPicker,
  ImageField,
  STATUS,
  VISIBILITY,
} from './fields';

/** Project settings: profile, look, status and visibility, and archiving. */
export function ProjectSettings() {
  const { tenantId, project, can } = useProject();
  const qc = useQueryClient();
  const toast = useToast();
  const manager = can('manager');
  const [f, setF] = useState({
    name: project.name,
    description: project.description,
    color: project.color,
    icon: project.icon,
    status: project.status as ProjectStatus,
    visibility: project.visibility as ProjectVisibility,
    logo: project.logo,
    coverImage: project.coverImage,
    explorer: project.explorer,
    reporting: project.reporting,
  });
  const dirty =
    JSON.stringify(f) !==
    JSON.stringify({
      name: project.name,
      description: project.description,
      color: project.color,
      icon: project.icon,
      status: project.status,
      visibility: project.visibility,
      logo: project.logo,
      coverImage: project.coverImage,
      explorer: project.explorer,
      reporting: project.reporting,
    });
  const save = useMutation({
    mutationFn: () => api.updateProject(tenantId, project.key, f),
    onSuccess: (p) => {
      qc.setQueryData(['project', tenantId, project.key], p);
      void qc.invalidateQueries({ queryKey: ['projects', tenantId] });
      toast('Project saved');
    },
  });
  const archive = useMutation({
    mutationFn: () => api.archiveProject(tenantId, project.key, !project.archived),
    onSuccess: (p) => {
      qc.setQueryData(['project', tenantId, project.key], p);
      void qc.invalidateQueries({ queryKey: ['projects', tenantId] });
    },
  });
  return (
    <div className="space-y-6">
      <SectionHead
        title="Settings"
        description="The project’s name, look, status and who can see it."
        actions={
          manager && (
            <Button
              onClick={() => save.mutate()}
              loading={save.isPending}
              disabled={!dirty || !f.name.trim()}
            >
              Save changes
            </Button>
          )
        }
      />
      <ErrorNotice error={save.error ?? archive.error} />
      <div>
        <div className="space-y-5">
          <fieldset disabled={!manager} className="min-w-0 space-y-5">
            <Section title="General" description="The project’s name, description and look.">
              <SettingRow title="Name" help="Shown in lists and on the project’s page">
                <Input
                  aria-label="Name"
                  value={f.name}
                  onChange={(e) => setF({ ...f, name: e.target.value })}
                />
              </SettingRow>
              <SettingRow title="Code" help="Web address; cannot change">
                <Input aria-label="Code" value={project.key} disabled className="h-10! font-mono" />
              </SettingRow>
              <SettingRow title="Description" help="What the project covers, in a sentence or two">
                <Textarea
                  aria-label="Description"
                  value={f.description}
                  onChange={(e) => setF({ ...f, description: e.target.value })}
                  rows={3}
                />
              </SettingRow>
              <SettingRow title="Icon and colour" help="Used when there is no logo">
                <div className="grid gap-3 sm:grid-cols-2">
                  <IconPicker
                    hideLabel
                    label="Icon"
                    value={f.icon}
                    color={f.color}
                    onChange={(icon) => setF({ ...f, icon })}
                  />
                  <ColourPicker
                    hideLabel
                    swatches={false}
                    value={f.color}
                    onChange={(color) => setF({ ...f, color })}
                  />
                </div>
              </SettingRow>
              <SettingRow title="Images" help="A logo, and a background for the project header">
                <div className="grid items-start gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
                  <ImageField
                    fill
                    hideLabel
                    label="Project logo"
                    intro="Logo"
                    value={f.logo}
                    onChange={(logo) => setF({ ...f, logo })}
                  />
                  <ImageField
                    hideLabel
                    label="Background image"
                    intro="Background"
                    aspect="wide"
                    maxSize={1600}
                    value={f.coverImage}
                    onChange={(coverImage) => setF({ ...f, coverImage })}
                  />
                </div>
              </SettingRow>
            </Section>
            <Section title="Access" description="Whether the project is live, and who can open it.">
              <SettingRow title="Status" help="Whether people can use the project yet">
                <ChoiceSelect
                  label="Status"
                  value={f.status}
                  options={STATUS}
                  onChange={(status) => setF({ ...f, status })}
                />
              </SettingRow>
              <SettingRow title="Visibility" help="Who can open it">
                <ChoiceSelect
                  label="Visibility"
                  value={f.visibility}
                  options={VISIBILITY}
                  onChange={(visibility) => setF({ ...f, visibility })}
                />
              </SettingRow>
            </Section>
            <Section title="Explorer" description="What people see when they open the project.">
              <ExplorerLayoutFields
                value={f.explorer}
                onChange={(explorer) => setF({ ...f, explorer })}
                dashboardCount={project.counts.dashboards}
              />
            </Section>
            <Section
              title="Data"
              description="Time periods and refreshing, for dashboards and map layers."
            >
              <ReportingFields
                value={f.reporting}
                onChange={(reporting) => setF({ ...f, reporting })}
              />
              <RefreshFields
                value={f.reporting.refresh}
                onChange={(refresh) => setF({ ...f, reporting: { ...f.reporting, refresh } })}
              />
            </Section>
          </fieldset>
          {manager && (
            <Section danger={!project.archived}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-ink">
                    {project.archived ? 'Archived project' : 'Archive project'}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {project.archived
                      ? 'Its scheduled automations are stopped. Restore it to use it again.'
                      : 'Stops its scheduled automations. You can restore it later.'}
                  </p>
                </div>
                <Button
                  variant={project.archived ? 'secondary' : 'danger'}
                  icon={project.archived ? ArchiveRestore : Archive}
                  onClick={async () =>
                    (await confirmDialog(
                      project.archived
                        ? `Restore “${project.name}”? The project can be used again.`
                        : `Archive “${project.name}”? Its scheduled automations stop. You can restore it later.`,
                      {
                        confirmLabel: project.archived ? 'Restore project' : 'Archive project',
                        danger: !project.archived,
                      },
                    )) && archive.mutate()
                  }
                  loading={archive.isPending}
                >
                  {project.archived ? 'Restore project' : 'Archive project'}
                </Button>
              </div>
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}
