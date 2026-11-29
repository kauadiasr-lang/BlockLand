// Gera o hash da senha do administrador para a variável de ambiente ADMIN_PASSWORD_HASH (assim a conta sobrevive a
// reinícios em hospedagem sem disco). Rode NA SUA MÁQUINA: `npm run admin:hash`. A senha é digitada aqui (não aparece na
// tela) e nunca deve ser colada em chat nem em arquivo. Só o hash é impresso; cole o hash na variável de ambiente do serviço.
import readline from 'node:readline';
import { hashPassword, MIN_PASSWORD } from '../server/admin.js';

function ask(question, hidden) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
    if (hidden && process.stdin.isTTY) { rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(s); }; }
    rl.question(question, (a) => { rl.close(); if (hidden && process.stdin.isTTY) process.stdout.write('\n'); resolve(a); });
  });
}
const pw = await ask('Senha do administrador: ', true);
if (pw.length < MIN_PASSWORD || pw.length > 128) { console.error(`A senha precisa ter de ${MIN_PASSWORD} a 128 caracteres.`); process.exit(1); }
if (process.stdin.isTTY) { const pw2 = await ask('Repita a senha: ', true); if (pw !== pw2) { console.error('As senhas não são iguais.'); process.exit(1); } }
console.log('\nADMIN_PASSWORD_HASH=' + hashPassword(pw));
console.log('\nCole esse valor (depois do "=") na variável de ambiente ADMIN_PASSWORD_HASH do serviço. Ele é só o hash; a senha não pode ser recuperada dele.');
