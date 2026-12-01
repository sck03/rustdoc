-- Part of the complete schema 19 baseline; never applied to an existing database.
CREATE TABLE request_revisions (
    id INTEGER PRIMARY KEY REFERENCES records(id) ON DELETE RESTRICT,
    request_id INTEGER NOT NULL REFERENCES records(id) ON DELETE RESTRICT,
    revision INTEGER NOT NULL CHECK(revision>0),
    body TEXT NOT NULL,
    UNIQUE(request_id,revision)
);
CREATE INDEX request_revisions_appointment ON request_revisions(json_extract(body,'$.appointment.id'));
CREATE TABLE workflow_instances (
    id TEXT PRIMARY KEY,
    request_id INTEGER NOT NULL,
    revision INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('Pending','Returned','Approved','Rejected','Withdrawn','Cancelled','Voided','Completed','HandedOff','Suspended','Terminated','Blocked')),
    generation INTEGER NOT NULL CHECK(generation BETWEEN 1 AND 1000),
    definition TEXT NOT NULL,
    suspended_at TEXT NOT NULL DEFAULT '',
    paused_seconds INTEGER NOT NULL DEFAULT 0 CHECK(paused_seconds>=0),
    participants TEXT NOT NULL DEFAULT '[]',
    FOREIGN KEY(request_id,revision) REFERENCES request_revisions(request_id,revision) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED
);
CREATE UNIQUE INDEX workflow_instances_revision ON workflow_instances(request_id,revision);
CREATE TABLE workflow_subinstances (
 id TEXT PRIMARY KEY,parent_instance_id TEXT NOT NULL REFERENCES workflow_instances(id),
 definition_id INTEGER NOT NULL REFERENCES records(id),definition_version INTEGER NOT NULL,
 submission_id INTEGER NOT NULL REFERENCES request_revisions(id),subflow_key TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN('Pending','Active','Completed','Cancelled','Blocked')),
 outcome TEXT NOT NULL DEFAULT 'Pending',generation INTEGER NOT NULL DEFAULT 1,
 outputs TEXT NOT NULL DEFAULT '{}',error_code TEXT NOT NULL DEFAULT '',
 control_outcome TEXT NOT NULL DEFAULT '',compensation_completed INTEGER NOT NULL DEFAULT 0 CHECK(compensation_completed IN(0,1)),
 node_keys TEXT NOT NULL,input_snapshot TEXT NOT NULL CHECK(COALESCE(json_type(input_snapshot,'$.sources'),'')='object'),
 UNIQUE(parent_instance_id,subflow_key)
);
CREATE TRIGGER subinstance_binding_update BEFORE UPDATE ON workflow_subinstances
WHEN OLD.id IS NOT NEW.id OR OLD.parent_instance_id IS NOT NEW.parent_instance_id
 OR OLD.definition_id IS NOT NEW.definition_id OR OLD.definition_version IS NOT NEW.definition_version
 OR OLD.submission_id IS NOT NEW.submission_id OR OLD.subflow_key IS NOT NEW.subflow_key
 OR OLD.node_keys IS NOT NEW.node_keys OR OLD.input_snapshot IS NOT NEW.input_snapshot
BEGIN SELECT RAISE(ABORT,'Immutable subflow binding'); END;
CREATE INDEX workflow_instances_state ON workflow_instances(state,request_id,revision);
CREATE TABLE handling_tasks (
    request_id INTEGER NOT NULL,
    revision INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('Pending','InProgress','Completed','Blocked','Cancelled')),
    result_status TEXT NOT NULL,
    PRIMARY KEY(request_id,revision),
    FOREIGN KEY(request_id,revision) REFERENCES request_revisions(request_id,revision) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE personnel_change_orders (
 request_id INTEGER PRIMARY KEY REFERENCES records(id) ON DELETE RESTRICT,
 revision INTEGER NOT NULL,
 actor_id INTEGER NOT NULL REFERENCES records(id) ON DELETE RESTRICT,
 context_id TEXT NOT NULL,
 effective_at TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('Pending','Applied','Blocked','Cancelled')),
 error_code TEXT NOT NULL,
 FOREIGN KEY(request_id,revision) REFERENCES request_revisions(request_id,revision) ON DELETE RESTRICT
);
CREATE INDEX personnel_orders_due ON personnel_change_orders(state,effective_at,request_id);
CREATE TABLE node_instances (
    instance_id TEXT NOT NULL REFERENCES workflow_instances(id) ON DELETE RESTRICT,
    generation INTEGER NOT NULL CHECK(generation BETWEEN 1 AND 1000),
    node_key TEXT NOT NULL,
    position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 31),
    definition TEXT NOT NULL,
    started_at TEXT NOT NULL,
    due_at TEXT NOT NULL,
    phase TEXT NOT NULL CHECK(phase IN('Decision','Fulfillment')),
    execution_state TEXT NOT NULL CHECK(execution_state IN('Pending','Active','Completed','Blocked','Cancelled')),
    execution TEXT,error_code TEXT NOT NULL DEFAULT '',
    escalation_cursor INTEGER NOT NULL DEFAULT 0 CHECK(escalation_cursor BETWEEN 0 AND 4),
    next_escalation_at TEXT NOT NULL DEFAULT '',
    reminder_level INTEGER NOT NULL DEFAULT 0 CHECK(reminder_level BETWEEN 0 AND 1),
    PRIMARY KEY(instance_id,generation,node_key),
    UNIQUE(instance_id,generation,position)
);
CREATE TABLE workflow_tasks (
    request_id INTEGER NOT NULL REFERENCES records(id) ON DELETE RESTRICT,
    submission INTEGER NOT NULL CHECK(submission>0),
    generation INTEGER NOT NULL CHECK(generation BETWEEN 1 AND 1000),
    task_key TEXT NOT NULL,
    node_key TEXT NOT NULL,
    stage INTEGER NOT NULL CHECK(stage BETWEEN 0 AND 31),
    assignee_id INTEGER NOT NULL REFERENCES records(id) ON DELETE RESTRICT,
    assignee_person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE RESTRICT,
    origin TEXT NOT NULL DEFAULT '{}',
    assignee_name TEXT NOT NULL,
    context_id TEXT NOT NULL,
    acted_by_context TEXT NOT NULL,
    acted_by_id INTEGER REFERENCES records(id) ON DELETE RESTRICT,
    acted_by_person_id INTEGER REFERENCES persons(id) ON DELETE RESTRICT,
    status TEXT NOT NULL CHECK(status IN ('Waiting','Approved','Rejected','Returned','Skipped','Cancelled')),
    active INTEGER NOT NULL CHECK(active IN (0,1)),
    independent INTEGER NOT NULL CHECK(independent IN (0,1)),
    mandatory INTEGER NOT NULL DEFAULT 0 CHECK(mandatory IN(0,1)),
    due_at TEXT NOT NULL,
    started_at TEXT NOT NULL,
    acted_at TEXT NOT NULL,
    elapsed_seconds INTEGER CHECK(elapsed_seconds>=0),
    note TEXT NOT NULL,
    acted_by_name TEXT NOT NULL,
    delegation_key TEXT NOT NULL,
    decision TEXT NOT NULL CHECK(decision IN ('All','Any','Ratio')),
    signature TEXT,
    source_generation INTEGER,
    FOREIGN KEY(request_id,submission,source_generation,task_key) REFERENCES workflow_tasks(request_id,submission,generation,task_key) ON DELETE RESTRICT,
    CHECK(source_generation IS NULL OR (source_generation>0 AND source_generation<generation)),
    CHECK((status IN ('Approved','Rejected','Returned') AND ((signature IS NOT NULL AND source_generation IS NULL) OR (signature IS NULL AND source_generation IS NOT NULL)) AND acted_by_id IS NOT NULL AND started_at<>'' AND acted_at<>'' AND elapsed_seconds IS NOT NULL AND active=0)
        OR (status IN ('Waiting','Skipped','Cancelled') AND signature IS NULL AND source_generation IS NULL AND acted_by_id IS NULL AND elapsed_seconds IS NULL)),
    PRIMARY KEY(request_id,submission,generation,task_key)
);
CREATE TABLE workflow_node_actors (
 instance_id TEXT NOT NULL,generation INTEGER NOT NULL,node_key TEXT NOT NULL,
 actor_id INTEGER NOT NULL REFERENCES records(id) ON DELETE RESTRICT,
 person_id INTEGER REFERENCES persons(id) ON DELETE RESTRICT,context_id TEXT NOT NULL,
 origin TEXT NOT NULL,administration INTEGER NOT NULL CHECK(administration IN(0,1)),
 activation_level INTEGER NOT NULL DEFAULT 0 CHECK(activation_level BETWEEN 0 AND 4),
 PRIMARY KEY(instance_id,generation,node_key,actor_id,context_id,activation_level),
 FOREIGN KEY(instance_id,generation,node_key) REFERENCES node_instances(instance_id,generation,node_key) ON DELETE RESTRICT
);
CREATE INDEX workflow_node_actors_inbox ON workflow_node_actors(actor_id,context_id,person_id,instance_id,generation);
CREATE INDEX workflow_tasks_inbox ON workflow_tasks(assignee_id,active,status,due_at,request_id);
CREATE INDEX workflow_tasks_actor ON workflow_tasks(acted_by_id,request_id);
CREATE INDEX workflow_tasks_generation ON workflow_tasks(request_id,submission,generation,stage,task_key);
CREATE TABLE workflow_operations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    request_id INTEGER NOT NULL REFERENCES records(id) ON DELETE RESTRICT,
    submission INTEGER NOT NULL,
    generation INTEGER NOT NULL,
    actor_id INTEGER REFERENCES records(id) ON DELETE RESTRICT,
    execution_identity TEXT NOT NULL DEFAULT 'User' CHECK(execution_identity IN('User','System')),
    context_id TEXT NOT NULL,
    command TEXT NOT NULL,
    reason TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    details TEXT NOT NULL
);
CREATE TABLE command_receipts (
    actor_id INTEGER NOT NULL REFERENCES records(id) ON DELETE RESTRICT,
    context_id TEXT NOT NULL,
    command_key TEXT NOT NULL CHECK(length(command_key) BETWEEN 8 AND 128),
    command TEXT NOT NULL,
    target_id INTEGER NOT NULL CHECK(target_id>0),
    request_digest TEXT NOT NULL CHECK(length(request_digest)=64),
    result TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY(actor_id,context_id,command_key)
);
CREATE TABLE workflow_activations (
 id INTEGER PRIMARY KEY AUTOINCREMENT,company TEXT NOT NULL REFERENCES organization_units(code),
 definition_key TEXT NOT NULL,definition_record_id INTEGER NOT NULL REFERENCES records(id),
 definition_version INTEGER NOT NULL CHECK(definition_version>0),expected_active_version INTEGER NOT NULL,
 expected_active_enabled INTEGER NOT NULL CHECK(expected_active_enabled IN(0,1)),
 actor_id INTEGER NOT NULL REFERENCES records(id),context_id TEXT NOT NULL,command_key TEXT NOT NULL,
 request_digest TEXT NOT NULL CHECK(length(request_digest)=64),activate_at TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN('Pending','Applied','Blocked','Cancelled')),
 failure TEXT NOT NULL DEFAULT 'null' CHECK(json_valid(failure)),version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(actor_id,context_id,command_key)
);
CREATE INDEX workflow_activations_due ON workflow_activations(state,activate_at,id);
CREATE INDEX workflow_activations_company ON workflow_activations(company,activate_at,id) WHERE state IN('Pending','Blocked');
CREATE VIEW workflow_current_tasks AS SELECT t.* FROM workflow_tasks t JOIN workflow_instances w ON w.request_id=t.request_id AND w.revision=t.submission AND w.generation=t.generation;
CREATE TRIGGER request_revision_update BEFORE UPDATE ON request_revisions BEGIN SELECT RAISE(ABORT,'Immutable submitted material'); END;
CREATE TRIGGER request_revision_delete BEFORE DELETE ON request_revisions BEGIN SELECT RAISE(ABORT,'Immutable submitted material'); END;
CREATE TRIGGER workflow_signature_update BEFORE UPDATE ON workflow_tasks
WHEN (OLD.signature IS NOT NULL OR OLD.source_generation IS NOT NULL)
 AND (OLD.request_id IS NOT NEW.request_id
 OR OLD.submission IS NOT NEW.submission
 OR OLD.generation IS NOT NEW.generation
 OR OLD.task_key IS NOT NEW.task_key
 OR OLD.node_key IS NOT NEW.node_key
 OR OLD.stage IS NOT NEW.stage
 OR OLD.assignee_id IS NOT NEW.assignee_id
 OR OLD.assignee_person_id IS NOT NEW.assignee_person_id
 OR OLD.origin IS NOT NEW.origin
 OR OLD.assignee_name IS NOT NEW.assignee_name
 OR OLD.context_id IS NOT NEW.context_id
 OR OLD.acted_by_context IS NOT NEW.acted_by_context
 OR OLD.acted_by_id IS NOT NEW.acted_by_id
 OR OLD.acted_by_person_id IS NOT NEW.acted_by_person_id
 OR OLD.status IS NOT NEW.status
 OR OLD.independent IS NOT NEW.independent
 OR OLD.mandatory IS NOT NEW.mandatory
 OR OLD.due_at IS NOT NEW.due_at
 OR OLD.started_at IS NOT NEW.started_at
 OR OLD.acted_at IS NOT NEW.acted_at
 OR OLD.elapsed_seconds IS NOT NEW.elapsed_seconds
 OR OLD.note IS NOT NEW.note
 OR OLD.acted_by_name IS NOT NEW.acted_by_name
 OR OLD.delegation_key IS NOT NEW.delegation_key
 OR OLD.decision IS NOT NEW.decision
 OR OLD.signature IS NOT NEW.signature
 OR OLD.source_generation IS NOT NEW.source_generation)
BEGIN SELECT RAISE(ABORT,'Immutable workflow signature'); END;
CREATE TRIGGER workflow_signature_delete BEFORE DELETE ON workflow_tasks WHEN OLD.signature IS NOT NULL OR OLD.source_generation IS NOT NULL BEGIN SELECT RAISE(ABORT,'Immutable workflow signature'); END;
CREATE TRIGGER workflow_operation_update BEFORE UPDATE ON workflow_operations BEGIN SELECT RAISE(ABORT,'Immutable workflow operation'); END;
CREATE TRIGGER workflow_operation_delete BEFORE DELETE ON workflow_operations BEGIN SELECT RAISE(ABORT,'Immutable workflow operation'); END;
CREATE VIEW workflow_plans AS SELECT w.id,json_set(w.definition,'$.participants',json(w.participants),'$.subflowProgress',json((SELECT json_group_object(s.subflow_key,json_object('state',s.state,'outcome',s.outcome,'outputs',json(s.outputs),'errorCode',s.error_code,'controlOutcome',s.control_outcome,'compensationCompleted',json(CASE WHEN s.compensation_completed=1 THEN 'true' ELSE 'false' END))) FROM workflow_subinstances s WHERE s.parent_instance_id=w.id)),'$.suspendedAt',w.suspended_at,'$.pausedSeconds',w.paused_seconds,'$.generation',w.generation,'$.nodes',json((SELECT json_group_array(json(value)) FROM (SELECT json_set(n.definition,'$.startedAt',n.started_at,'$.dueAt',n.due_at,'$.state',n.execution_state,'$.execution',json(n.execution),'$.errorCode',n.error_code,'$.escalationCursor',n.escalation_cursor,'$.reminderLevel',n.reminder_level,'$.nextEscalationAt',n.next_escalation_at) AS value FROM node_instances n WHERE n.instance_id=w.id AND n.generation=w.generation ORDER BY n.position) q)),'$.steps',json((SELECT json_group_array(json(value)) FROM (SELECT COALESCE(t.signature,json_set(s.signature,'$.sourceGeneration',t.source_generation),json_object('taskKey',t.task_key,'stage',t.stage,'decision',t.decision,'approverUserId',t.assignee_id,'approverPersonId',t.assignee_person_id,'origin',json(t.origin),'actedByPersonId',t.acted_by_person_id,'verificationValues',json_object(),'confirmedReviewPoints',json_array(),'approverName',t.assignee_name,'approverContext',t.context_id,'mandatory',json(CASE WHEN t.mandatory=1 THEN 'true' ELSE 'false' END),'status',t.status,'actedByUserId',t.acted_by_id,'actedByName',t.acted_by_name,'actedByContext',t.acted_by_context,'actedAt',t.acted_at,'note',t.note,'delegationKey',t.delegation_key,'sourceGeneration',t.source_generation)) AS value FROM workflow_tasks t LEFT JOIN workflow_tasks s ON s.request_id=t.request_id AND s.submission=t.submission AND s.generation=t.source_generation AND s.task_key=t.task_key WHERE t.request_id=w.request_id AND t.submission=w.revision AND t.generation=w.generation ORDER BY t.stage,t.task_key) q))) AS body FROM workflow_instances w;
CREATE VIEW record_rows AS
SELECT r.id,r.kind,r.identity,r.version,r.owner_id,r.company,r.department,r.search_document,
    CASE WHEN w.id IS NULL THEN CASE WHEN v.id IS NULL THEN r.body ELSE (SELECT json_group_object(j.key,json(CASE j.type WHEN 'text' THEN json_quote(j.value) WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE CAST(j.value AS TEXT) END)) FROM (SELECT a.key,a.value,a.type FROM json_each(v.body) a WHERE NOT EXISTS (SELECT 1 FROM json_each(r.body) b WHERE b.key=a.key) UNION ALL SELECT b.key,b.value,b.type FROM json_each(r.body) b) j) END ELSE json_set(CASE WHEN v.id IS NULL THEN r.body ELSE (SELECT json_group_object(j.key,json(CASE j.type WHEN 'text' THEN json_quote(j.value) WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE CAST(j.value AS TEXT) END)) FROM (SELECT a.key,a.value,a.type FROM json_each(v.body) a WHERE NOT EXISTS (SELECT 1 FROM json_each(r.body) b WHERE b.key=a.key) UNION ALL SELECT b.key,b.value,b.type FROM json_each(r.body) b) j) END,'$.approvalPlan',json(p.body),'$.status',CASE WHEN w.suspended_at<>'' AND w.state='Pending' THEN 'Suspended' WHEN w.state='Withdrawn' AND r.kind<>'oa-submission' THEN 'Draft' WHEN w.state='Voided' AND r.kind<>'oa-submission' THEN 'Cancelled' WHEN w.state='Approved' AND r.kind<>'oa-submission' THEN COALESCE(h.result_status,w.state) ELSE w.state END) END AS body
FROM identity_rows r
LEFT JOIN request_revisions v ON v.id=r.id AND r.kind='oa-submission'
LEFT JOIN workflow_instances w ON w.request_id=CASE WHEN v.id IS NOT NULL THEN v.request_id ELSE r.id END
    AND w.revision=CASE WHEN v.id IS NOT NULL THEN v.revision ELSE CAST(NULLIF(r.body->>'submissionNumber','') AS BIGINT) END
LEFT JOIN workflow_plans p ON p.id=w.id
LEFT JOIN handling_tasks h ON h.request_id=w.request_id AND h.revision=w.revision;
-- Lists project graph metadata without materializing full signature payloads.
CREATE VIEW workflow_list_plans AS SELECT w.id,json_set(w.definition,'$.participants',json(w.participants),'$.subflowProgress',json((SELECT json_group_object(s.subflow_key,json_object('state',s.state,'outcome',s.outcome,'outputs',json_object(),'errorCode',s.error_code,'controlOutcome',s.control_outcome,'compensationCompleted',json(CASE WHEN s.compensation_completed=1 THEN 'true' ELSE 'false' END))) FROM workflow_subinstances s WHERE s.parent_instance_id=w.id)),'$.suspendedAt',w.suspended_at,'$.pausedSeconds',w.paused_seconds,'$.generation',w.generation,'$.nodes',json((SELECT json_group_array(json(value)) FROM (SELECT json_set(n.definition,'$.startedAt',n.started_at,'$.dueAt',n.due_at,'$.state',n.execution_state,'$.execution',json(CASE WHEN n.execution IS NULL THEN NULL ELSE json_set(json_remove(n.execution,'$.verificationValues','$.note'),'$.verificationValues',json_object(),'$.note','') END),'$.errorCode',n.error_code,'$.escalationCursor',n.escalation_cursor,'$.reminderLevel',n.reminder_level,'$.nextEscalationAt',n.next_escalation_at) AS value FROM node_instances n WHERE n.instance_id=w.id AND n.generation=w.generation ORDER BY n.position) q)),'$.steps',json((SELECT json_group_array(json(value)) FROM (SELECT json_object('taskKey',t.task_key,'stage',t.stage,'decision',t.decision,'approverUserId',t.assignee_id,'approverPersonId',t.assignee_person_id,'origin',json(t.origin),'actedByPersonId',t.acted_by_person_id,'verificationValues',json_object(),'confirmedReviewPoints',json_array(),'approverName',t.assignee_name,'approverContext',t.context_id,'mandatory',json(CASE WHEN t.mandatory=1 THEN 'true' ELSE 'false' END),'status',t.status,'actedByUserId',t.acted_by_id,'actedByName',t.acted_by_name,'actedByContext',t.acted_by_context,'actedAt',t.acted_at,'note','','delegationKey',t.delegation_key,'sourceGeneration',t.source_generation) AS value FROM workflow_tasks t WHERE t.request_id=w.request_id AND t.submission=w.revision AND t.generation=w.generation ORDER BY t.stage,t.task_key) q))) AS body FROM workflow_instances w;
CREATE VIEW workflow_list_records AS
SELECT r.id,r.kind,r.identity,r.version,r.owner_id,r.company,r.department,r.search_document,
    CASE WHEN w.id IS NULL THEN CASE WHEN v.id IS NULL THEN r.body ELSE (SELECT json_group_object(j.key,json(CASE j.type WHEN 'text' THEN json_quote(j.value) WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE CAST(j.value AS TEXT) END)) FROM (SELECT a.key,a.value,a.type FROM json_each(v.body) a WHERE NOT EXISTS (SELECT 1 FROM json_each(r.body) b WHERE b.key=a.key) UNION ALL SELECT b.key,b.value,b.type FROM json_each(r.body) b) j) END ELSE json_set(CASE WHEN v.id IS NULL THEN r.body ELSE (SELECT json_group_object(j.key,json(CASE j.type WHEN 'text' THEN json_quote(j.value) WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE CAST(j.value AS TEXT) END)) FROM (SELECT a.key,a.value,a.type FROM json_each(v.body) a WHERE NOT EXISTS (SELECT 1 FROM json_each(r.body) b WHERE b.key=a.key) UNION ALL SELECT b.key,b.value,b.type FROM json_each(r.body) b) j) END,'$.approvalPlan',json(p.body),'$.status',CASE WHEN w.suspended_at<>'' AND w.state='Pending' THEN 'Suspended' WHEN w.state='Withdrawn' AND r.kind<>'oa-submission' THEN 'Draft' WHEN w.state='Voided' AND r.kind<>'oa-submission' THEN 'Cancelled' WHEN w.state='Approved' AND r.kind<>'oa-submission' THEN COALESCE(h.result_status,w.state) ELSE w.state END) END AS body
FROM identity_rows r
LEFT JOIN request_revisions v ON v.id=r.id AND r.kind='oa-submission'
LEFT JOIN workflow_instances w ON w.request_id=CASE WHEN v.id IS NOT NULL THEN v.request_id ELSE r.id END
    AND w.revision=CASE WHEN v.id IS NOT NULL THEN v.revision ELSE CAST(NULLIF(r.body->>'submissionNumber','') AS BIGINT) END
LEFT JOIN workflow_list_plans p ON p.id=w.id
LEFT JOIN handling_tasks h ON h.request_id=w.request_id AND h.revision=w.revision;
CREATE VIEW workflow_record_filters AS
SELECT r.id,r.kind,r.identity,r.version,r.owner_id,r.company,r.department,r.search_document,
 CASE WHEN w.id IS NULL THEN r.body ELSE json_set(r.body,'$.status',CASE WHEN w.suspended_at<>'' AND w.state='Pending' THEN 'Suspended' WHEN w.state='Withdrawn' THEN 'Draft' WHEN w.state='Voided' THEN 'Cancelled' WHEN w.state='Approved' THEN COALESCE(h.result_status,w.state) ELSE w.state END) END AS body
FROM records r LEFT JOIN workflow_instances w ON w.request_id=r.id AND w.revision=CAST(NULLIF(r.body->>'submissionNumber','') AS BIGINT)
LEFT JOIN handling_tasks h ON h.request_id=w.request_id AND h.revision=w.revision;
