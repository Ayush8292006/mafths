import { execFileSync } from 'node:child_process';

export default function globalSetup() {
  execFileSync('npm', ['run', 'db:reset'], { stdio: 'inherit', shell: true });
}
