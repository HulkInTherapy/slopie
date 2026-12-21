/**
 * `slopie` with no verb. On a terminal it is the Wrapped: the argv is routed to `wrapped` so every flag
 * (--codex-dir, --width, …) goes through normal option parsing. Off a terminal, with --json, or with
 * --help/--version it is not (the tour, the version and help keep their 1.9 behaviour).
 */
const VALUED = new Set(['--width', '--claude-dir', '--codex-dir', '--pi-dir', '--opencode-dir', '--grok-dir', '--grok-cli-dir', '--t3-dir', '--potsherd-dir']);
const NOT_WRAPPED = new Set(['--json', '-h', '--help', '-v', '--version']);

/** The first operand after any leading global options and their values. */
export function firstOperand(args: readonly string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (!a.startsWith('-')) return a;
    if (VALUED.has(a)) i++;
  }
}

/** True when argv (after node and the script) names no verb. */
export function isBare(args: readonly string[]): boolean {
  return firstOperand(args) === undefined;
}

/** The argv to parse when a bare `slopie` should run the Wrapped, else null. */
export function bareArgv(argv: readonly string[], tty: boolean): string[] | null {
  const args = argv.slice(2);
  if (!tty || !isBare(args) || args.some(a => NOT_WRAPPED.has(a.split('=')[0]!))) return null;
  return [...argv.slice(0, 2), 'wrapped', ...args];
}
