import {createHash} from 'node:crypto';
import type {SourceFacts} from './extract.js';
import type {ToolSummary} from './contracts.js';

// Only fixed, public tool names may reach the recap. MCP and custom names can
// contain private host/project identifiers. Count them without recording them.
const known = new Map((
  'Bash Read Edit MultiEdit Write Grep Glob LS Task Agent TaskOutput TaskStop TodoWrite TodoRead Skill NotebookEdit ' +
  'WebSearch WebFetch AskUserQuestion ToolSearch EnterPlanMode ExitPlanMode TaskCreate TaskUpdate TaskGet TaskList ' +
  'exec wait js shell_command exec_command write_stdin apply_patch update_plan view_image spawn_agent send_message wait_agent close_agent ' +
  'request_user_input request_user_input_async list_agents list_mcp_resources read_mcp_resource web_search ' +
  'Shell Find Search run_shell_command read_file write_file list_directory search_file_content replace ' +
  'patch codesearch lsp question delegate_task'
).split(' ').map(name => [name.toLowerCase(), name]));

const key = (value: string) => createHash('sha256').update(value).digest('base64url').slice(0, 20);
export interface ToolFact {
  at: number | null;
  id: string;
  label: string;
  custom?: string;
  inherited?: boolean;
}

export function recordTool(facts: Pick<SourceFacts, 'toolCalls'>, at: number | null, id: string | null, name: unknown, inherited = false): void {
  const value = typeof name === 'string' ? name.trim().toLowerCase() : '';
  const raw = value === 'unknown' || value === 'tool' ? '' : value;
  const label = known.get(raw);
  const calls = facts.toolCalls ??= [];
  calls.push({at, id: key(id ? 'id:' + id : 'row:' + calls.length + ':' + at),
    label: label ?? (raw.startsWith('mcp__') ? 'MCP tools' : 'Other tools'),
    ...(!label && raw ? {custom: key(raw)} : {}), ...(inherited ? {inherited} : {})});
}

export function toolSummary(sources: SourceFacts[], scope: (s: SourceFacts) => string,
  inRange: (t: number | null) => boolean, projectAllowed: (p: string | null) => boolean,
  forgotten: Set<SourceFacts>): ToolSummary | undefined {
  const seen = new Set<string>(), kinds = new Set<string>(), counts = new Map<string, number>();
  for (const s of sources) {
    if (!s.toolCalls?.length || s.excluded || !projectAllowed(s.project)) continue;
    const prefix = (scope(s) || s.harness) + ':';
    for (const c of s.toolCalls) {
      if ((c.inherited && forgotten.has(s)) || !inRange(c.at)) continue;
      const id = prefix + c.id;
      if (seen.has(id)) continue;
      seen.add(id);
      if (c.custom || c.label !== 'Other tools') kinds.add(c.custom ?? c.label);
      counts.set(c.label, (counts.get(c.label) ?? 0) + 1);
    }
  }
  if (!seen.size) return;
  const rows = [...counts].map(([name, calls]) => ({name, calls})).sort((a,b) => b.calls - a.calls || a.name.localeCompare(b.name));
  return {total: seen.size, distinct: kinds.size, rows};
}
