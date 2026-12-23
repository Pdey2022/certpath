-- Beta only. Existing attempts refer to the original immutable V1 text.
ALTER TABLE beta_answers ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
CREATE TABLE beta_items (
 mode TEXT NOT NULL CHECK(mode IN ('practice','mock')),
 position INTEGER NOT NULL, revision INTEGER NOT NULL,
 body TEXT NOT NULL CHECK(json_valid(body)),
 state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','reviewed','published','withdrawn')),
 author TEXT REFERENCES users(id), reviewer TEXT REFERENCES users(id), publisher TEXT REFERENCES users(id),
 actor TEXT REFERENCES users(id), changed INTEGER,
 PRIMARY KEY(mode,position,revision)
);
INSERT INTO beta_items(mode,position,revision,body) VALUES
('practice',1,1,'["A warehouse may close for a week. What identifies which services must recover first?","Risk register","Business impact analysis","Asset scan","Code review",1,"A business impact analysis establishes the consequences of disruption over time and identifies dependencies."]'),
('practice',2,1,'["A project has residual risk within the agreed tolerance. Who should formally accept it?","Assigned risk owner","External auditor","System operator","Test engineer",0,"The authorised risk owner is accountable for the business decision."]'),
('practice',3,1,'["A supplier requests a complete customer export for a postcode survey. What should the team do first?","Compress the file","Email the export","Identify the minimum fields needed","Extend retention",2,"Defining the purpose and minimum fields reduces unnecessary disclosure."]'),
('practice',4,1,'["Who normally decides the classification of a newly created dataset?","Backup operator","Network engineer","Data custodian","Data owner",3,"The owner determines sensitivity and handling requirements. Custodians implement them."]'),
('practice',5,1,'["A database administrator can create and approve their own payments. Which design addresses this conflict?","More frequent backups","Separate creation and approval roles","Longer passwords","Higher availability",1,"Separating duties prevents one person from completing both parts of a sensitive transaction."]'),
('practice',6,1,'["An analyst changes teams. Which action best limits privilege creep?","Remove obsolete access and approve the new role","Keep both roles indefinitely","Rename the account","Rotate the laptop",0,"A transfer review checks the complete set of rights against current duties."]'),
('practice',7,1,'["An application should grant access based on department, resource sensitivity and device health. Which model fits?","Discretionary access alone","Static group lists","Attribute-based access control","Shared accounts",2,"Attribute policies evaluate properties of the requester, resource and context together."]'),
('practice',8,1,'["Which pair represents two different authentication factors?","Password and PIN","PIN and recovery answer","Two fingerprints","Hardware token and PIN",3,"Possession of a token and knowledge of a PIN are distinct factors."]'),
('practice',9,1,'["A service checks a user identity and then checks whether the user can edit a record. What is the second check?","Identification","Authorisation","Authentication","Accounting",1,"Authorisation determines permitted actions after identity is established."]'),
('practice',10,1,'["A recovery plan allows losing up to 15 minutes of transactions. Which objective is this?","RPO","RTO","MTTR","MTBF",0,"The recovery point objective defines the tolerable gap in recovered data."]'),
('practice',11,1,'["A payroll system must be restored within four hours after an outage. Which measure records this target?","RPO","Annual loss expectancy","RTO","Mean time between failures",2,"The recovery time objective sets the targeted duration for restoring service."]'),
('practice',12,1,'["A backup job reports success every night. What gives the strongest evidence of recoverability?","Check free disk space","Count backup files","Read the schedule","Perform a restore and validate records",3,"A verified restore exercises both the backup and recovery process."]'),
('practice',13,1,'["Two servers share one power supply. What remains despite server redundancy?","A single point of failure","A missing audit log","A classification error","An access review gap",0,"Loss of the shared supply can disable both servers."]'),
('practice',14,1,'["Which control limits traffic between finance and guest devices?","Asset labels","Network segmentation with enforced rules","More bandwidth","Clock synchronisation",1,"Enforced boundaries restrict communication between networks."]'),
('practice',15,1,'["Which property is most directly affected when an unauthorised edit changes an invoice total?","Availability","Confidentiality","Integrity","Portability",2,"Integrity concerns the accuracy and authorised modification of data."]'),
('practice',16,1,'["A service must continue during routine server maintenance. What helps most?","Longer retention","Extra audit fields","An updated policy","Tested failover to another server",3,"Failover provides a working alternative while a server is unavailable."]'),
('practice',17,1,'["A team needs to correlate logs from multiple regions. What should it establish first?","Consistent clock synchronisation","A common screen resolution","Larger monitors","More dashboards",0,"Reliable timestamps support reconstruction of the order of events."]'),
('practice',18,1,'["An investigator transfers evidence to a laboratory. What records custody throughout the transfer?","Release calendar","Chain of custody","Network diagram","Risk appetite",1,"The custody record tracks handlers, times and transfers."]'),
('practice',19,1,'["Which exercise lets leaders discuss decisions in a simulated incident without interrupting services?","Full interruption","Unplanned shutdown","Tabletop exercise","Live failover",2,"A tabletop uses a scenario to rehearse decisions and responsibilities."]'),
('practice',20,1,'["What should follow containment and recovery to improve future incident handling?","Discard all logs","Close every alert","Remove response roles","A lessons-learned review",3,"A review identifies improvements and assigns follow-up actions."]'),
('practice',21,1,'["A new web service is still being designed. How can the team identify trust boundaries early?","Threat modelling","Invoice review","End-of-life disposal","Availability reporting",0,"Threat modelling maps data flows and trust boundaries while changes are inexpensive."]'),
('practice',22,1,'["Which practice provides independent scrutiny before a code change is merged?","Author self-approval","Peer review","Automatic formatting alone","A longer release name",1,"Another reviewer can identify defects and assumptions the author missed."]'),
('practice',23,1,'["Which activity checks that a resolved defect does not return in a future release?","Capacity planning","Asset valuation","Regression testing","Supplier selection",2,"A regression test rechecks previously expected behaviour after changes."]'),
('practice',24,1,'["A firm needs repeatable secure settings for every new laptop. What should it maintain?","A contact list","A procurement invoice","A generic network map","An approved configuration baseline",3,"A baseline specifies the settings against which deployed devices can be checked."]'),
('practice',25,1,'["A control saves an estimated £12,000 in annual losses and costs £5,000 annually. What is the estimated annual net benefit?","£7,000","£17,000","£5,000","£12,000",0,"Subtract the annual control cost from the estimated annual loss reduction."]'),
('mock',1,1,'["Which metric best shows whether leaver access is removed promptly?","Accounts created","Number of systems","Percentage disabled within the target time","Passwords changed",2,"The metric measures timely completion against the actual control objective."]'),
('mock',2,1,'["A critical process depends on an external supplier. What best establishes whether its recovery plan meets your needs?","Supplier headcount","A joint recovery exercise against agreed objectives","A list of offices","A marketing brochure",1,"An exercise demonstrates how the dependency behaves during recovery."]'),
('mock',3,1,'["A team discovers that a project has no accountable risk decision maker. What should management establish first?","A larger log archive","More frequent scans","A second dashboard","An authorised risk owner",3,"Risk decisions require named authority and accountability."]'),
('mock',4,1,'["A developer needs temporary access for one maintenance window. What best meets least privilege?","Scoped access that expires after the window","Permanent administrator access","Shared support credentials","All production roles",0,"Scope and expiry limit both capability and duration."]'),
('mock',5,1,'["Which control is primarily detective?","Locked cabinet","Alert on unexpected configuration changes","Door barrier","Mandatory approval before release",1,"An alert identifies a change that has already occurred."]'),
('mock',6,1,'["An outage affects one site and its local backups. What design most directly addresses this shared exposure?","Faster local storage","A second local rack","A tested copy in an independent location","Larger local disks",2,"Independent storage avoids the same site failure and testing verifies recovery."]'),
('mock',7,1,'["Which information best guides the order of business service restoration?","Server purchase date","Alphabetical system name","Team size","Business impact and service dependencies",3,"Critical outcomes and dependencies determine a workable restoration order."]'),
('mock',8,1,'["A policy exception has been approved temporarily. What is most important for ongoing oversight?","An owner and review deadline","A longer document title","A different file format","A new logo",0,"Ownership and a deadline prevent indefinite exceptions without review."]'),
('mock',9,1,'["Which method checks an application while it is running?","Source inspection","Dynamic testing","Requirements review","Architecture sketching",1,"Dynamic tests observe the behaviour of executing software."]'),
('mock',10,1,'["An audit finds the same control gap repeatedly. What best demonstrates remediation?","More meeting invitations","A promise from the owner","Independent retesting against the control objective","Closing the ticket without evidence",2,"Retesting supplies evidence that the corrective action works."]');
CREATE VIEW beta_current AS SELECT * FROM beta_items i WHERE revision=(
 SELECT MAX(revision) FROM beta_items WHERE mode=i.mode AND position=i.position);
CREATE TABLE beta_flags(
 id TEXT PRIMARY KEY NOT NULL,user_id TEXT NOT NULL,mode TEXT NOT NULL,position INTEGER NOT NULL,
 revision INTEGER NOT NULL,reason TEXT NOT NULL CHECK(reason IN ('answer','ambiguous','outdated','explanation')),
 state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','investigating','confirmed','dismissed')),
 created INTEGER NOT NULL,actor TEXT REFERENCES users(id),changed INTEGER,
 UNIQUE(user_id,mode,position),
 FOREIGN KEY(user_id,mode,position) REFERENCES beta_answers(user_id,mode,position),
 FOREIGN KEY(mode,position,revision) REFERENCES beta_items(mode,position,revision)
);
CREATE INDEX beta_flags_items ON beta_flags(mode,position,revision);
CREATE INDEX beta_metrics ON beta_answers(mode,position,revision);
CREATE TRIGGER beta_item_immutable BEFORE UPDATE OF body,mode,position,revision ON beta_items
BEGIN SELECT RAISE(ABORT,'create a revision'); END;
CREATE TRIGGER beta_item_change AFTER UPDATE ON beta_items BEGIN
 INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
 VALUES(lower(hex(randomblob(16))),NEW.actor,'question_'||NEW.state,'beta_item',NEW.mode||':'||NEW.position||':'||NEW.revision,'CISSP editorial decision',NEW.changed);
END;
CREATE TRIGGER beta_item_revision AFTER INSERT ON beta_items BEGIN
 INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
 VALUES(lower(hex(randomblob(16))),NEW.author,'question_revised','beta_item',NEW.mode||':'||NEW.position||':'||NEW.revision,'CISSP revision',NEW.changed);
END;
CREATE TRIGGER beta_flag_change AFTER UPDATE ON beta_flags BEGIN
 INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
 VALUES(lower(hex(randomblob(16))),NEW.actor,'report_'||NEW.state,'beta_flag',NEW.id,NEW.reason,NEW.changed);
END;
