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
app.use('/api/billing',         require('./routes/billing.routes'));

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
// If the DB isn't reachable yet (e.g. MySQL still starting), keep retrying every 30s
// in the background so new tables appear as soon as it's up — the API still starts.
const { ensureSchema } = require('./db/ensure-schema');
function runSchemaCheck(attempt = 1) {
  return ensureSchema().catch(err => {
    console.error(`Schema check failed (attempt ${attempt}): ${err.message} — retrying in 30s`);
    setTimeout(() => runSchemaCheck(attempt + 1), 30000);
  });
}
runSchemaCheck().finally(() => app.listen(PORT, () => console.log(`EkkamOne API running on port ${PORT}`)));
