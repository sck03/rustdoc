PRAGMA foreign_keys = ON;
CREATE TABLE schema_model (version INTEGER PRIMARY KEY,model TEXT NOT NULL,shape TEXT NOT NULL);
CREATE TABLE schema_version (version INTEGER PRIMARY KEY CHECK(version = 19));
INSERT INTO schema_version VALUES (19);
CREATE TABLE handling_services (company TEXT NOT NULL, service_id TEXT NOT NULL, category TEXT NOT NULL, name_key TEXT NOT NULL, enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), revision INTEGER NOT NULL CHECK(revision>0), body TEXT NOT NULL CHECK(json_valid(body)), PRIMARY KEY(company,service_id));
CREATE UNIQUE INDEX handling_services_name ON handling_services(company,category,name_key);
CREATE INDEX handling_services_category ON handling_services(company,category,enabled,service_id);
CREATE TABLE handling_service_assignees (company TEXT NOT NULL, service_id TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES records(id), PRIMARY KEY(company,service_id,user_id), FOREIGN KEY(company,service_id) REFERENCES handling_services(company,service_id) ON DELETE CASCADE);
CREATE INDEX handling_service_accounts ON handling_service_assignees(user_id,company);
CREATE TABLE records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    identity TEXT,
    version INTEGER NOT NULL CHECK(version > 0),
    owner_id INTEGER NOT NULL,
    company TEXT NOT NULL,
    department TEXT NOT NULL,
    body TEXT NOT NULL CHECK(json_valid(body)),
    hs_search TEXT,
    search_document TEXT GENERATED ALWAYS AS (
        CASE WHEN length(CAST(body AS BLOB))<=65536
        THEN template_normalize(record_json(body)) ELSE NULL END
    ) STORED,
    UNIQUE(kind, identity),
    CHECK(kind<>'attachments' OR COALESCE(json_type(body,'$.invoiceId')='integer' AND typeof(json_extract(body,'$.invoiceId'))='integer' AND json_extract(body,'$.invoiceId')>0,0)),
    CHECK(kind<>'people' OR json_remove(COALESCE(body->>'profile','{}'),'$.fullName','$.workEmail','$.workPhone','$.workLocation')='{}')
);
CREATE INDEX personal_due ON records(owner_id,(body->>'dueOn'),id) WHERE kind='personal';
CREATE INDEX personal_alarm ON records((body->>'alarm'),owner_id,id) WHERE kind='personal' AND (body->>'alarm')<>'';
CREATE INDEX information_date ON records((body->>'sortAt') DESC,id DESC) WHERE kind='article';
CREATE TABLE import_preview_rows (
    preview_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK(position >= 0),
    body TEXT NOT NULL CHECK(json_valid(body) AND json_type(body)='object'),
    change_type TEXT GENERATED ALWAYS AS (COALESCE(json_extract(body,'$.changeType'),'')) STORED,
    PRIMARY KEY(preview_id,position)
);
CREATE INDEX import_preview_rows_change ON import_preview_rows(preview_id,change_type,position);
CREATE TABLE personnel_private_profiles (
    person_id INTEGER PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
    body TEXT NOT NULL CHECK(json_valid(body) AND json_type(body)='object')
);
CREATE INDEX records_kind_id ON records(kind, id DESC);
CREATE INDEX records_hs_feedback_query ON records(hs_search, id) WHERE kind='hs-feedback';
CREATE INDEX records_source_page ON records(kind, CAST(json_extract(body,'$.sourceId') AS TEXT), id DESC) WHERE CAST(json_extract(body,'$.sourceId') AS TEXT) IS NOT NULL;
CREATE INDEX records_opportunity_history_page ON records(kind, CAST(json_extract(body,'$.opportunityId') AS TEXT), id DESC) WHERE CAST(json_extract(body,'$.opportunityId') AS TEXT) IS NOT NULL;
CREATE INDEX attachment_invoice ON records(json_extract(body,'$.invoiceId')) WHERE kind='attachments';
CREATE INDEX records_scope ON records(kind, company, department, owner_id);
CREATE INDEX records_company_page ON records(kind, company, id DESC);
CREATE INDEX records_oa_application ON records(kind, company, json_extract(body,'$.definitionKey'), id DESC) WHERE kind='oa-general';
CREATE TABLE organization_units (
    id INTEGER PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
    code TEXT NOT NULL UNIQUE,
    parent_id INTEGER REFERENCES organization_units(id) DEFERRABLE INITIALLY DEFERRED,
    unit_kind TEXT NOT NULL CHECK(unit_kind IN ('Company','Group')),
    UNIQUE(id,code)
);
CREATE INDEX organization_units_parent ON organization_units(parent_id,id);
CREATE TABLE organization_departments (
    id INTEGER PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
    unit_id INTEGER NOT NULL REFERENCES organization_units(id),
    code TEXT NOT NULL,
    parent_id INTEGER,
    UNIQUE(unit_id,code), UNIQUE(id,unit_id), UNIQUE(id,unit_id,code),
    FOREIGN KEY(parent_id,unit_id) REFERENCES organization_departments(id,unit_id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE personnel_memberships (
    person_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    company TEXT NOT NULL, department TEXT NOT NULL, job_title TEXT NOT NULL,
    starts_on TEXT NOT NULL, ends_on TEXT NOT NULL, is_primary INTEGER NOT NULL CHECK(is_primary IN (0,1)),
    id TEXT PRIMARY KEY NOT NULL CHECK(length(id) BETWEEN 1 AND 64),
    unit_id INTEGER NOT NULL,
    department_id INTEGER NOT NULL,
    FOREIGN KEY(unit_id,company) REFERENCES organization_units(id,code),
    FOREIGN KEY(department_id,unit_id,department) REFERENCES organization_departments(id,unit_id,code),
    CHECK(starts_on='' OR ends_on='' OR starts_on<=ends_on)
);
CREATE INDEX personnel_memberships_unit ON personnel_memberships(company,department,person_id);
CREATE UNIQUE INDEX personnel_memberships_primary ON personnel_memberships(person_id) WHERE is_primary=1 AND ends_on='';
CREATE TABLE reporting_relations (
    appointment_id TEXT NOT NULL REFERENCES personnel_memberships(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    manager_appointment_id TEXT NOT NULL REFERENCES personnel_memberships(id) DEFERRABLE INITIALLY DEFERRED,
    relation_type TEXT NOT NULL CHECK(relation_type IN ('Line','Functional')),
    PRIMARY KEY(appointment_id,manager_appointment_id,relation_type),
    CHECK(appointment_id<>manager_appointment_id)
);
CREATE INDEX reporting_relations_manager ON reporting_relations(manager_appointment_id,appointment_id);
CREATE INDEX records_unit_access ON records(json_extract(body,'$.userId'),company,id) WHERE kind='unit-access';
CREATE INDEX records_office_employee ON records(kind, company, json_extract(body,'$.employeeId'), json_extract(body,'$.status')) WHERE kind IN ('oa-leave','oa-expense','oa-travel','oa-overtime','oa-purchase','oa-general');
CREATE INDEX records_office_parent ON records(kind, company, json_extract(body,'$.requestId'), id DESC) WHERE kind IN ('oa-event','oa-attachment');
CREATE TABLE history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    record_id INTEGER NOT NULL,
    version INTEGER NOT NULL,
    action TEXT NOT NULL,
    actor_id INTEGER NOT NULL,
    occurred_at TEXT NOT NULL,
    note TEXT NOT NULL
);
CREATE INDEX history_record ON history(kind, record_id, id DESC);
CREATE TABLE invoice_status_history (
    invoice_id INTEGER NOT NULL,
    version INTEGER NOT NULL CHECK(version > 0),
    body TEXT NOT NULL CHECK(json_valid(body)),
    PRIMARY KEY(invoice_id, version)
);
CREATE TABLE audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    record_id INTEGER NOT NULL,
    version INTEGER NOT NULL,
    action TEXT NOT NULL,
    actor_id INTEGER NOT NULL,
    occurred_at TEXT NOT NULL,
    body TEXT NOT NULL CHECK(json_valid(body))
);
CREATE INDEX audit_logs_time ON audit_logs(occurred_at, id DESC);
CREATE TABLE credentials (
    user_id INTEGER PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
    salt BLOB NOT NULL,
    password_hash BLOB NOT NULL,
    iterations INTEGER NOT NULL CHECK(iterations >= 600000)
);
CREATE TABLE settings (
    name TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    body TEXT NOT NULL CHECK(json_valid(body))
);
CREATE TABLE files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    record_id INTEGER NOT NULL REFERENCES records(id) ON DELETE RESTRICT,
    file_name TEXT NOT NULL,
    media_type TEXT NOT NULL,
    digest TEXT NOT NULL,
    content BLOB NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX files_record ON files(kind, record_id);
CREATE TABLE file_objects (
    reference_count BIGINT NOT NULL DEFAULT 0 CHECK(reference_count>=0),
    digest TEXT PRIMARY KEY CHECK(length(digest)=64),
    size_bytes INTEGER NOT NULL CHECK(size_bytes>0),
    created_at TEXT NOT NULL
);
CREATE TABLE file_versions (
    record_id INTEGER NOT NULL REFERENCES records(id) ON DELETE RESTRICT,
    kind TEXT NOT NULL,
    file_name TEXT NOT NULL,
    media_type TEXT NOT NULL,
    digest TEXT NOT NULL REFERENCES file_objects(digest) ON DELETE RESTRICT,
    created_at TEXT NOT NULL,
    PRIMARY KEY(record_id,kind)
);
CREATE INDEX file_versions_object ON file_versions(digest);
CREATE TABLE file_storage_totals (
    id INTEGER PRIMARY KEY CHECK(id=1),
    file_count BIGINT NOT NULL CHECK(file_count>=0),
    physical_bytes BIGINT NOT NULL CHECK(physical_bytes>=0),
    logical_bytes BIGINT NOT NULL CHECK(logical_bytes>=0),
    referenced_bytes BIGINT NOT NULL CHECK(referenced_bytes>=0)
);
INSERT INTO file_storage_totals VALUES(1,0,0,0,0);
CREATE TABLE file_usage_totals (
    company TEXT PRIMARY KEY,
    logical_bytes BIGINT NOT NULL CHECK(logical_bytes>=0)
);
CREATE TRIGGER file_object_added AFTER INSERT ON file_objects BEGIN
    UPDATE file_storage_totals SET file_count=file_count+1, physical_bytes=physical_bytes+NEW.size_bytes WHERE id=1;
END;
CREATE TRIGGER file_object_removed AFTER DELETE ON file_objects BEGIN
    UPDATE file_storage_totals SET file_count=file_count-1, physical_bytes=physical_bytes-OLD.size_bytes WHERE id=1;
END;
CREATE TRIGGER file_version_added AFTER INSERT ON file_versions BEGIN
    UPDATE file_storage_totals SET logical_bytes=logical_bytes+(SELECT size_bytes FROM file_objects WHERE digest=NEW.digest),
        referenced_bytes=referenced_bytes+(SELECT CASE WHEN reference_count=0 THEN size_bytes ELSE 0 END FROM file_objects WHERE digest=NEW.digest) WHERE id=1;
    UPDATE file_objects SET reference_count=reference_count+1 WHERE digest=NEW.digest;
    INSERT INTO file_usage_totals(company,logical_bytes)
        SELECT COALESCE(json_extract(r.body,'$.companyScope'),''),o.size_bytes FROM records r JOIN file_objects o ON o.digest=NEW.digest WHERE r.id=NEW.record_id
        ON CONFLICT(company) DO UPDATE SET logical_bytes=logical_bytes+excluded.logical_bytes;
END;
CREATE TRIGGER file_version_removed AFTER DELETE ON file_versions BEGIN
    UPDATE file_storage_totals SET logical_bytes=logical_bytes-(SELECT size_bytes FROM file_objects WHERE digest=OLD.digest),
        referenced_bytes=referenced_bytes-(SELECT CASE WHEN reference_count=1 THEN size_bytes ELSE 0 END FROM file_objects WHERE digest=OLD.digest) WHERE id=1;
    UPDATE file_objects SET reference_count=reference_count-1 WHERE digest=OLD.digest;
    UPDATE file_usage_totals SET logical_bytes=logical_bytes-(SELECT size_bytes FROM file_objects WHERE digest=OLD.digest)
        WHERE company=(SELECT COALESCE(json_extract(body,'$.companyScope'),'') FROM records WHERE id=OLD.record_id);
END;
CREATE TRIGGER file_version_immutable BEFORE UPDATE ON file_versions BEGIN
    SELECT RAISE(ABORT,'file versions are immutable');
END;
CREATE TRIGGER file_owner_changed AFTER UPDATE OF body ON records
WHEN COALESCE(json_extract(OLD.body,'$.companyScope'),'')<>COALESCE(json_extract(NEW.body,'$.companyScope'),'') BEGIN
    UPDATE file_usage_totals SET logical_bytes=logical_bytes-(SELECT COALESCE(SUM(o.size_bytes),0) FROM file_versions v JOIN file_objects o ON o.digest=v.digest WHERE v.record_id=NEW.id)
        WHERE company=COALESCE(json_extract(OLD.body,'$.companyScope'),'');
    INSERT INTO file_usage_totals(company,logical_bytes)
        SELECT COALESCE(json_extract(NEW.body,'$.companyScope'),''),COALESCE(SUM(o.size_bytes),0) FROM file_versions v JOIN file_objects o ON o.digest=v.digest WHERE v.record_id=NEW.id
        ON CONFLICT(company) DO UPDATE SET logical_bytes=logical_bytes+excluded.logical_bytes;
END;
CREATE TABLE attachment_history (
    record_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('revision','event')),
    sequence INTEGER NOT NULL CHECK(sequence>0),
    body TEXT NOT NULL CHECK(json_valid(body) AND json_type(body)='object'),
    PRIMARY KEY(record_id,kind,sequence)
);
CREATE TABLE report_resource_links (
    source_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    owner_record_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    source_kind TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    PRIMARY KEY(source_id,resource_id)
);
CREATE INDEX report_resource_links_resource ON report_resource_links(resource_id,owner_record_id);
CREATE TABLE report_resource_uploaders (
    resource_record_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL,
    PRIMARY KEY(resource_record_id,user_id)
);
CREATE INDEX report_resource_uploaders_actor ON report_resource_uploaders(user_id,resource_record_id);
CREATE TABLE file_migrations (storage_identity TEXT PRIMARY KEY);
CREATE TABLE file_migration_queue (
    storage_identity TEXT NOT NULL REFERENCES file_migrations(storage_identity) ON DELETE CASCADE,
    digest TEXT NOT NULL REFERENCES file_objects(digest) ON DELETE CASCADE,
    PRIMARY KEY(storage_identity,digest)
);
CREATE TRIGGER queue_file_migrations AFTER INSERT ON file_objects BEGIN
    INSERT INTO file_migration_queue(storage_identity,digest) SELECT storage_identity,NEW.digest FROM file_migrations;
END;
CREATE TABLE file_locations (
    storage_identity TEXT NOT NULL,
    digest TEXT NOT NULL REFERENCES file_objects(digest) ON DELETE CASCADE,
    archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
    PRIMARY KEY(storage_identity,digest)
);
CREATE UNIQUE INDEX file_archive_route ON file_locations(digest) WHERE archived=1;


CREATE INDEX records_status_page ON records(kind, json_extract(body,'$.status'), id DESC);
CREATE INDEX records_template_catalog ON records(json_extract(body,'$.reportType'), json_extract(body,'$.status'), json_extract(body,'$.name'), id) WHERE kind='report-templates';
CREATE INDEX records_template_version ON records(json_extract(body,'$.templateKind'), json_extract(body,'$.templateId'), json_extract(body,'$.content.versionNumber') DESC, id) WHERE kind='template-versions';
CREATE INDEX records_job_owner_time ON records(owner_id, json_extract(body,'$.createdAt') DESC, id DESC) WHERE kind='background-jobs';


CREATE INDEX records_hs_code_order ON records(kind, json_extract(body,'$.code') COLLATE BINARY, id) WHERE kind='hs-codes';
CREATE INDEX records_hs_current_code ON records(kind, lower(json_extract(body,'$.status')), CAST(json_extract(body,'$.effectiveYear') AS TEXT), json_extract(body,'$.code') COLLATE BINARY, id) WHERE kind='hs-codes';
CREATE INDEX records_hs_example_order ON records(kind, CASE WHEN json_extract(body,'$.isManuallyVerified')=1 THEN 0 ELSE 1 END, json_extract(body,'$.updatedAt') DESC, id) WHERE kind='hs-examples';
CREATE INDEX records_hs_example_rank ON records(kind, CASE WHEN json_extract(body,'$.isManuallyVerified')=1 THEN 0 ELSE 1 END, COALESCE(json_extract(body,'$.useCount'),0) DESC, json_extract(body,'$.updatedAt') DESC, id) WHERE kind='hs-examples';



-- Relational references are published atomically with the versioned record.
CREATE TABLE personnel_accounts (
    person_id INTEGER PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL UNIQUE REFERENCES records(id),
    UNIQUE(person_id,user_id)
);
CREATE TABLE organization_duties (
    organization_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
    appointment_id TEXT NOT NULL REFERENCES personnel_memberships(id) DEFERRABLE INITIALLY DEFERRED,
    duty_kind TEXT NOT NULL CHECK(duty_kind IN ('Primary','Delegate')),
    workflow_kinds TEXT NOT NULL,
    PRIMARY KEY(organization_id,appointment_id)
);
CREATE INDEX organization_duties_appointment ON organization_duties(appointment_id,organization_id);
CREATE TABLE unit_access_roles (
    id INTEGER PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES records(id),
    unit_id INTEGER NOT NULL REFERENCES organization_units(id),
    appointment_id TEXT REFERENCES personnel_memberships(id) DEFERRABLE INITIALLY DEFERRED,
    mode TEXT NOT NULL CHECK(mode IN ('Business','Collaboration','Administration')),
    source_mode TEXT NOT NULL CHECK(source_mode IN ('Independent','Template')),
    is_active INTEGER NOT NULL CHECK(is_active IN (0,1)),
    template_id INTEGER REFERENCES permission_schemes(id),
    authority_role_id INTEGER REFERENCES unit_access_roles(id) DEFERRABLE INITIALLY DEFERRED,
    CHECK((mode='Business' AND appointment_id IS NOT NULL) OR (mode<>'Business' AND appointment_id IS NULL))
);
CREATE INDEX unit_access_roles_user ON unit_access_roles(user_id,unit_id,is_active);
CREATE TABLE permission_schemes (
    id INTEGER PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
    owner_unit_id INTEGER REFERENCES organization_units(id),
    code TEXT NOT NULL,
    UNIQUE(owner_unit_id,code)
);
CREATE UNIQUE INDEX permission_schemes_platform_code ON permission_schemes(code) WHERE owner_unit_id IS NULL;
CREATE TABLE unit_access_grants (
    role_id INTEGER NOT NULL REFERENCES unit_access_roles(id) ON DELETE CASCADE,
    resource_key TEXT NOT NULL,
    action TEXT NOT NULL,
    data_scope TEXT NOT NULL CHECK(data_scope IN ('own','department','company','all')),
    PRIMARY KEY(role_id,resource_key,action)
);

-- Company-owned catalog natural keys are encoded as [company, key]; fresh schema only.
CREATE INDEX records_invoice_versions ON records(company, json_extract(body,'$.invoiceNo'), id DESC) WHERE kind='invoices';
CREATE INDEX records_product_code ON records(template_normalize(json_extract(body,'$.productCode')), company, id DESC) WHERE kind='products';

-- Removed permanent file versions remain protected until archival review.
CREATE TABLE retention_policies (
    archive_class TEXT PRIMARY KEY,
    days INTEGER NOT NULL CHECK(days BETWEEN 0 AND 36500),
    revision BIGINT NOT NULL CHECK(revision>0)
);
CREATE TABLE retention_holds (
    digest TEXT PRIMARY KEY REFERENCES file_objects(digest) ON DELETE CASCADE,
    active INTEGER NOT NULL CHECK(active IN (0,1)),
    reason TEXT NOT NULL,
    revision BIGINT NOT NULL CHECK(revision>0)
);
CREATE TABLE file_retention_refs (
    id TEXT PRIMARY KEY,
    record_id BIGINT NOT NULL,
    file_kind TEXT NOT NULL,
    archive_class TEXT NOT NULL,
    file_name TEXT NOT NULL,
    company TEXT NOT NULL,
    digest TEXT NOT NULL REFERENCES file_objects(digest) ON DELETE RESTRICT,
    basis_date TEXT,
    revision BIGINT NOT NULL CHECK(revision>0)
);
CREATE INDEX file_retention_digest ON file_retention_refs(digest,id);
CREATE INDEX file_retention_class_date ON file_retention_refs(archive_class,basis_date,id);
CREATE TABLE file_retention_totals (id INTEGER PRIMARY KEY CHECK(id=1), protected_bytes BIGINT NOT NULL CHECK(protected_bytes>=0));
INSERT INTO file_retention_totals VALUES(1,0);
CREATE TABLE capacity_daily (
    day TEXT NOT NULL,
    location TEXT NOT NULL,
    physical_bytes BIGINT NOT NULL CHECK(physical_bytes>=0),
    logical_bytes BIGINT NOT NULL CHECK(logical_bytes>=0),
    reclaimable_bytes BIGINT NOT NULL CHECK(reclaimable_bytes>=0),
    PRIMARY KEY(day,location)
);
CREATE TRIGGER retained_file_added AFTER INSERT ON file_retention_refs BEGIN
    UPDATE file_retention_totals SET protected_bytes=protected_bytes+(SELECT CASE WHEN (SELECT COUNT(*) FROM file_retention_refs WHERE digest=NEW.digest)=1 THEN size_bytes ELSE 0 END FROM file_objects WHERE digest=NEW.digest) WHERE id=1;
    UPDATE file_storage_totals SET referenced_bytes=referenced_bytes+(SELECT CASE WHEN reference_count=0 THEN size_bytes ELSE 0 END FROM file_objects WHERE digest=NEW.digest) WHERE id=1;
    UPDATE file_objects SET reference_count=reference_count+1 WHERE digest=NEW.digest;
END;
CREATE TRIGGER retained_file_removed AFTER DELETE ON file_retention_refs BEGIN
    UPDATE file_retention_totals SET protected_bytes=protected_bytes-(SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM file_retention_refs WHERE digest=OLD.digest) THEN size_bytes ELSE 0 END FROM file_objects WHERE digest=OLD.digest) WHERE id=1;
    UPDATE file_storage_totals SET referenced_bytes=referenced_bytes-(SELECT CASE WHEN reference_count=1 THEN size_bytes ELSE 0 END FROM file_objects WHERE digest=OLD.digest) WHERE id=1;
    UPDATE file_objects SET reference_count=reference_count-1 WHERE digest=OLD.digest;
END;

CREATE TRIGGER retain_removed_version BEFORE DELETE ON file_versions BEGIN
    INSERT INTO file_retention_refs(id,record_id,file_kind,archive_class,file_name,company,digest,basis_date,revision) SELECT CAST(v.record_id AS TEXT)||':'||v.kind||':'||v.digest,v.record_id,v.kind,r.kind,v.file_name,COALESCE(json_extract(r.body,'$.companyScope'),''),v.digest,NULL,1 FROM file_versions v JOIN records r ON r.id=v.record_id WHERE r.kind NOT IN ('report-images','personal') AND v.record_id=OLD.record_id AND v.kind=OLD.kind ON CONFLICT(id) DO NOTHING;
END;
