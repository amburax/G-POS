# AMBURAX G-POS — PORT 55432 WINDOWS EXCLUSION BLOCKER REPORT

| Field | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS (Enterprise Point of Sale) |
| **Document ID** | `AMB-BLOCKER-PORT-55432` |
| **Authority** | AGENT 00 — MASTER ENGINEERING ORCHESTRATOR |
| **Date** | 2026-11-17T13:58:00+05:30 |
| **Trigger Rule** | Phase C.3 Section 3 & 4 Mandate ("If any isolation condition cannot be established, STOP and report the blocker.") |
| **Status** | **HARD STOP — AWAITING OWNER PORT AUTHORIZATION** |

---

## 1. Executive Summary

During **Phase C.3 Execution**, Docker Desktop was successfully verified, and the daemon was confirmed healthy. However, attempting to bind the disposable PostgreSQL 16 container to port `55432` failed immediately with a Windows OS socket access violation (`WSAEACCES 10013`).

Investigation revealed that port `55432` is directly inside a **Windows Hyper-V / WSL2 reserved dynamic port exclusion range** (`55390 - 55489`).

In accordance with strict Project Owner instructions:
> *"Do not improvise a different database or port to bypass isolation checks."*  
> *"If any isolation condition cannot be established, STOP and report the blocker."*

AGENT 00 has executed an immediate **HARD STOP** without improvising an alternative port, and requests Project Owner authorization to use verified alternative port **5434** (or another owner-designated port).

---

## 2. Technical Evidence & Error Capture

### 2.1 Docker Daemon Error Output
```
Container amburax-postgres Creating 
Container amburax-postgres Created 
Container amburax-postgres Starting 
Error response from daemon: ports are not available: exposing port TCP 0.0.0.0:55432 -> 127.0.0.1:0: 
listen tcp 0.0.0.0:55432: bind: An attempt was made to access a socket in a way forbidden by its access permissions.
```

### 2.2 Windows Kernel Port Exclusion Verification (`netsh`)
Command: `netsh interface ipv4 show excludedportrange protocol=tcp`
Output:
```
Protocol tcp Port Exclusion Ranges

Start Port    End Port      
----------    --------      
     50000       50059     *
     55290       55389      
     55390       55489      <-- Port 55432 is trapped in this range!
     55490       55589      
     55590       55689      

* - Administered port exclusions.
```

### 2.3 Direct Node.js Loopback Socket Probe
Command: `server.listen(55432, '127.0.0.1')`
Result:
```
Bind error: listen EACCES: permission denied 127.0.0.1:55432
```

---

## 3. Host Port Status Inventory

| Port | Status | Owning Process / Reason | Usable for Test Container? |
| :---: | :---: | :--- | :---: |
| **5432** | **OCCUPIED** | PID 9040 (`postgres.exe` — pre-existing host PostgreSQL service) | **NO** (Collision risk) |
| **5433** | **FREE** | Zero listeners, but excluded from prompt | Needs verification |
| **55432** | **FORBIDDEN** | Windows Hyper-V dynamic exclusion range `55390-55489` | **NO** (Kernel OS EACCES block) |
| **5434** | **FREE & TESTED** | Tested; loopback binds with zero errors. Configured in `docker-compose.yml`. | **YES (RECOMMENDED)** |

---

## 4. Root Cause of Port 5434 in `docker-compose.yml`

In `docker-compose.yml` (line 28), the port mapping was previously committed as:
```yaml
ports:
  - "${POSTGRES_PORT:-5434}:5432"
```
And in `D:/amburax-projects/AMBURAX-PULSE/G-POS/.env`, `POSTGRES_PORT=5434` was set.

This reveals that previous engineering sessions on this exact Windows machine had already encountered the `55432` Windows Hyper-V port exclusion and resolved it by assigning port `5434`.

---

## 5. Action Required from Project Owner

To proceed with Phase C.3 execution:

Please approve **Option A** (Recommended):
- **Authorize publishing the disposable PostgreSQL 16 container on port `5434`** (with dedicated database `amburax_test`), while preserving all isolation invariants and running all 70 integration tests and 23 E2E tests against `localhost:5434/amburax_test`.

Or choose **Option B**:
- Restart Windows Network / WinNAT (`net stop winnat` followed by `net start winnat` in an elevated administrative shell) to attempt releasing the dynamic range `55390 - 55489`. (Note: may require machine reboot or administrative privileges).
