-- =============================================================================
-- EkkamOne Portal — Reference / Lookup Seed Data
-- Run after schema.sql. Safe to re-run (INSERT IGNORE).
-- This seeds only lookup tables — NOT business data.
-- =============================================================================

-- Revenue types
INSERT IGNORE INTO revenue_types (name, sort_order) VALUES
  ('Services',   0),
  ('Billing',    1),
  ('Incentive',  2),
  ('OEM',        3),
  ('License',    4);

-- Project types
INSERT IGNORE INTO project_types (name, sort_order) VALUES
  ('Cloud Migration',          0),
  ('Application Development',  1),
  ('Cloud Consulting',         2),
  ('Data Engineering',         3),
  ('Managed Services',         4),
  ('Platform Services',        5),
  ('Staffing',                 6),
  ('Greenfield Implementation',7),
  ('Billing',                  8),
  ('OEM Incentives',           9);

-- Default expense line items
INSERT IGNORE INTO expense_line_items (name, section, sort_order) VALUES
  ('Telephone',              'opex',  1),
  ('Office Rent',            'opex',  2),
  ('Travel & Entertainment', 'opex',  3),
  ('Miscellaneous',          'opex',  4),
  ('Software Licenses',      'opex',  5),
  ('Marketing',              'opex',  6),
  ('Professional Fees',      'opex',  7),
  ('Laptop / Hardware',      'capex', 1),
  ('Server / Infrastructure','capex', 2);
