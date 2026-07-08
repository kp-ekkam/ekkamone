require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('./pool');

async function seed() {
  const name     = process.argv[2] || 'Admin';
  const email    = process.argv[3] || 'admin@ekkam.com';
  const password = process.argv[4] || 'Ekkam@2025';

  try {
    const hash = await bcrypt.hash(password, 12);
    await pool.query(
      'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
      [name, email, hash]
    );
    console.log(`✅ User created: ${email} / ${password}`);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      console.log('ℹ️  User already exists:', email);
    } else {
      console.error('❌ Error:', err.message);
    }
  } finally {
    await pool.end();
  }
}

seed();
