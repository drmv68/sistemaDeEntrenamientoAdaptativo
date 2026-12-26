import bcrypt from 'bcryptjs';
import { newPasswordError } from '../src/lib/passwordPolicy.ts';

let password = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) password += chunk;
password = password.replace(/\r?\n$/, '');
const error = newPasswordError(password);
if (error) {
  console.error(error);
  process.exitCode = 1;
} else {
  console.log(await bcrypt.hash(password, 12));
}
