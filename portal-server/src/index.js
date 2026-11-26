require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const morgan  = require('morgan');

const app = express();

app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json());
app.use(morgan('dev'));

app.use('/api/auth',      require('./routes/auth.routes'));
app.use('/api/users',     require('./routes/users.routes'));
app.use('/api/customers', require('./routes/customers.routes'));
app.use('/api/projects',  require('./routes/projects.routes'));
app.use('/api/revenue',   require('./routes/revenue.routes'));
app.use('/api/expenses',  require('./routes/expenses.routes'));
app.use('/api/employees', require('./routes/employees.routes'));
app.use('/api/pl',        require('./routes/pl.routes'));
app.use('/api/reports',   require('./routes/reports.routes'));
app.use('/api/sales',     require('./routes/sales.routes'));
app.use('/api/import',    require('./routes/import.routes'));
app.use('/api/documents', require('./routes/documents.routes'));
app.use('/api/rbac',      require('./routes/rbac.routes'));
app.use('/api/settings',        require('./routes/settings.routes'));
app.use('/api/cloud-accounts',  require('./routes/cloud-accounts.routes'));
app.use('/api/uploads',         require('./routes/uploads.routes'));
app.use('/api/delivery',        require('./routes/delivery.routes'));

const path = require('path');
app.use('/api/uploads/files', require('express').static(
  path.join(__dirname, '..', 'uploads'),
  { setHeaders: (res) => res.setHeader('Cache-Control', 'private, max-age=3600') }
));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.use((err, req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 3001;

// Re-apply any schema updates a DB restore may have dropped, then start listening.
// A failed check is logged but doesn't stop the server.
require('./db/ensure-schema').ensureSchema()
  .catch(err => console.error('Schema check failed:', err.message))
  .finally(() => app.listen(PORT, () => console.log(`EkkamOne API running on port ${PORT}`)));
