export function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '');
}

export function parentPath(p: string): string {
  const n = normalizePath(p);
  const idx = n.lastIndexOf('/');
  return idx <= 0 ? '' : n.slice(0, idx);
}

export function basename(p: string): string {
  const n = normalizePath(p);
  const idx = n.lastIndexOf('/');
  return idx < 0 ? n : n.slice(idx + 1);
}

export function extname(p: string): string {
  const b = basename(p);
  const idx = b.lastIndexOf('.');
  return idx < 0 ? '' : b.slice(idx);
}

export function joinPath(...parts: string[]): string {
  return parts.map(normalizePath).filter(Boolean).join('/');
}

export function isPathInside(child: string, parent: string): boolean {
  const c = normalizePath(child);
  const p = normalizePath(parent);
  return c === p || c.startsWith(p + '/');
}

export function languageForPath(p: string): string {
  const ext = extname(p).toLowerCase();
  const map: Record<string, string> = {
    '.ts': 'typescript', '.tsx': 'typescript',
    '.js': 'javascript', '.jsx': 'javascript',
    '.rs': 'rust', '.py': 'python',
    '.c': 'c', '.cpp': 'cpp', '.h': 'c',
    '.json': 'json', '.css': 'css',
    '.html': 'html', '.md': 'markdown',
    '.toml': 'toml', '.yaml': 'yaml', '.yml': 'yaml',
  };
  return map[ext] || 'plaintext';
}

export function buildFileTree(paths: string[]): any[] {
  const root: any[] = [];
  const dirs = new Map<string, any>();
  for (const p of paths.sort()) {
    const parts = normalizePath(p).split('/').filter(Boolean);
    let current = root;
    let acc = '';
    for (let i = 0; i < parts.length; i++) {
      acc = acc ? acc + '/' + parts[i] : parts[i];
      if (i === parts.length - 1) {
        current.push({ path: acc, name: parts[i], type: 'file' });
      } else {
        if (!dirs.has(acc)) {
          const node = { path: acc, name: parts[i], type: 'dir', children: [] };
          dirs.set(acc, node);
          current.push(node);
        }
        current = dirs.get(acc)!.children;
      }
    }
  }
  return root;
}

export class InvalidPathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidPathError';
  }
}

export function validatePath(p: string): string {
  const n = normalizePath(p);
  if (!n || n.startsWith('/') || n.includes('..')) {
    throw new InvalidPathError(`Invalid path: ${p}`);
  }
  return n;
}

export function resolveProjectRef(projectId: string, filePath: string): string {
  return `projects/${projectId}/${normalizePath(filePath)}`;
}

export function slugifyProjectId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
