import bcrypt from 'bcryptjs';
let password = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) password += chunk;
password = password.replace(/\r?\n$/, '');
if (password.length < 12 || Buffer.byteLength(password) > 72)
  throw Error('Usa al menos 12 caracteres y máximo 72 bytes.');
console.log(await bcrypt.hash(password, 12));
