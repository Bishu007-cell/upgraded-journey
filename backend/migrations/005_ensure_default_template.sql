-- Ensure default template exists
INSERT IGNORE INTO form_templates (id, template_name, description, is_active, is_default) 
VALUES (1, 'General Registration', 'Default registration form', TRUE, TRUE);

-- Ensure system fields exist
INSERT IGNORE INTO form_fields (field_name, field_label, field_type, is_system_field) VALUES
('full_name', 'Full Name', 'text', TRUE),
('email', 'Email', 'email', TRUE),
('phone_number', 'Phone Number', 'text', TRUE),
('sex', 'Sex', 'dropdown', TRUE),
('education_level', 'Education Level', 'dropdown', TRUE),
('education_place', 'Education Place', 'text', TRUE),
('sector', 'Sector', 'dropdown', TRUE),
('age', 'Age', 'number', TRUE),
('year_of_service', 'Years of Service', 'number', TRUE);

-- Link system fields to default template
INSERT IGNORE INTO template_field_config (template_id, field_id, is_active, is_required, display_order)
SELECT 1, id, TRUE, 
  CASE 
    WHEN field_name IN ('full_name', 'email', 'phone_number', 'sex', 'education_level', 'education_place', 'age', 'year_of_service') THEN TRUE 
    ELSE FALSE 
  END,
  id
FROM form_fields 
WHERE is_system_field = TRUE;

-- Add sex options
INSERT IGNORE INTO form_field_options (form_field_id, option_value, display_order)
SELECT (SELECT id FROM form_fields WHERE field_name = 'sex'), 'male', 1
UNION ALL
SELECT (SELECT id FROM form_fields WHERE field_name = 'sex'), 'female', 2;

-- Add education level options
INSERT IGNORE INTO form_field_options (form_field_id, option_value, display_order)
SELECT (SELECT id FROM form_fields WHERE field_name = 'education_level'), 'degree', 1
UNION ALL
SELECT (SELECT id FROM form_fields WHERE field_name = 'education_level'), 'masters', 2
UNION ALL
SELECT (SELECT id FROM form_fields WHERE field_name = 'education_level'), 'phd', 3;

-- Add sector options
INSERT IGNORE INTO form_field_options (form_field_id, option_value, display_order)
SELECT (SELECT id FROM form_fields WHERE field_name = 'sector'), 'Technology', 1
UNION ALL
SELECT (SELECT id FROM form_fields WHERE field_name = 'sector'), 'Healthcare', 2
UNION ALL
SELECT (SELECT id FROM form_fields WHERE field_name = 'sector'), 'Education', 3
UNION ALL
SELECT (SELECT id FROM form_fields WHERE field_name = 'sector'), 'Finance', 4
UNION ALL
SELECT (SELECT id FROM form_fields WHERE field_name = 'sector'), 'Manufacturing', 5
UNION ALL
SELECT (SELECT id FROM form_fields WHERE field_name = 'sector'), 'Retail', 6
UNION ALL
SELECT (SELECT id FROM form_fields WHERE field_name = 'sector'), 'Construction', 7
UNION ALL
SELECT (SELECT id FROM form_fields WHERE field_name = 'sector'), 'Agriculture', 8
UNION ALL
SELECT (SELECT id FROM form_fields WHERE field_name = 'sector'), 'Transportation', 9
UNION ALL
SELECT (SELECT id FROM form_fields WHERE field_name = 'sector'), 'Other', 10;
