# STF-03 Staff module: requirement checklist

**Source documents:** `AMBURAX_POS_FINAL_ALL_MD_v8 (1)/SCREEN_MAP.md` (screens 11 Staff invitation acceptance, 50 Staff, 51 Attendance, 52 Shift management), `PHASES.md` (staff, attendance, shifts, cash, day close), `PERMISSIONS.md` (`user.invite`, `role.manage`, approval limits) and `MOBILE.md` (Staff, Attendance/Shift on mobile). There is no separate staff specification, so each line below is what those documents name, checked against the code on `lane/qa` (2026-12-26).

**How to use:** tick a box to approve that requirement as written. Status is what exists today: **built** (works and has a test), **partly** (some of it works, the gap is named) or **missing**.

## Team and roles

- [ ] The owner sees everyone in the store, their role and pending invitations (Staff screen, owner only). **built**. Evidence: `app/(app)/staff/page.tsx`, `src/test-integration/staffScreens.test.ts`.
- [ ] The owner invites someone by email to a store with a role, and can resend or revoke the invitation. **built**. Evidence: `server/tenant/invitation.ts`, `src/test/invitation.test.ts`.
- [ ] An invited person accepts and gets exactly the role they were invited with, never Owner. **built**. Evidence: `src/test/invitationAcceptance.test.ts`, `src/test/storeRoles.test.ts`.
- [ ] The owner changes someone's role. Only the five store roles can be given (Store manager, Sales associate, Cashier, Inventory manager, Accountant). **built** (fixed 2026-12-26: the Staff screen used to offer "Staff", a role nothing recognised). Evidence: `api/v1/staff/[userId]/route.ts`, `staffScreens.test.ts`.
- [ ] The owner removes someone from a store. The owner can't be removed. **built**. Evidence: `staffScreens.test.ts`.
- [ ] The owner disables an account and that person is signed out everywhere at once; re-enabling doesn't revive old sessions. **built**. Evidence: `staffPermissionsService.ts` `toggleStaffStatus`, `staffScreens.test.ts`.
- [ ] Role permissions screen: the owner sees the team, roles and invitations; nobody else can open it. **built** (fixed 2026-12-26: any signed-in user could see it). Evidence: `settings/security/permissions/page.tsx`, `src/test/permissionsPageAccess.test.tsx`.
- [ ] Custom module access per person (which menu areas they get). **partly**: it hides menu items only. Typing the address of a hidden screen still opens it, because no server check reads the module list. Evidence: `components/shell/AppSidebar.tsx`, `staffModulePermissions.test.ts`.
- [ ] The permission list in `PERMISSIONS.md` (for example `khata.collect`, `purchase.approve`, `commerce.publish`) as separate grantable permissions. **missing**: access is decided by role in each feature, not by a permission list. Evidence: `PERMISSIONS.md` vs. `server/sales/sellingRoles.ts`, `server/b2b/leads.ts` `canManageLeads`.
- [ ] Approval limits per role (`PERMISSIONS.md` "approval limit"). **partly**: an approval PIN exists for overrides, but there is no amount limit per role. Evidence: `staff/StaffClient.tsx` `StaffPinControl`, `src/test-integration/payoutApproval.test.ts`.
- [ ] Sign out when idle, chosen per person. **built**. Evidence: `server/identity/session.ts`, `src/test-integration/authA12A14.test.ts`.

## Attendance (screen 51)

- [ ] A person clocks in and out at their store, from the Attendance screen or the till. Out before in is refused. **built**. Evidence: `server/staff/attendance.ts` `punch`, `api/v1/staff/attendance/punch/route.ts`, `opsScreens.test.ts`, `staffScreens.test.ts`.
- [ ] Someone with no place in the store can't clock in there. **built**. Evidence: `opsScreens.test.ts`, `staffScreens.test.ts`.
- [ ] The day's roster shows who is in, out or absent, worked minutes, and late or half-day flags against the planned shift. **built**. Evidence: `attendance.ts` `roster`, `attendanceFlags`, `staffE5.test.ts`.
- [ ] Attendance corrections: a person asks, someone else approves; the original punch is kept, marked void. **built**. Evidence: `attendance.ts` `requestCorrection`/`decideCorrection`, `staffE5.test.ts`.
- [ ] Attendance on mobile (`MOBILE.md` 15). **partly**: the web screens are responsive; there is no separate mobile app. Evidence: `app/(app)/staff/attendance/page.tsx`.
- [ ] Monthly attendance report or export per person. **missing**. Evidence: none found under `server/staff/` or `settings/export`.

## Leave

- [ ] A person requests full or half-day leave; another manager approves or declines with a note; the person can cancel before it starts. **built**. Evidence: `server/staff/leave.ts`, `staffE5.test.ts`.
- [ ] Approved full-day leave blocks a shift being planned on that day. **built**. Evidence: `leave.ts` `blockingLeave`, `staffE5.test.ts`.
- [ ] Leave balances or yearly entitlement. **missing**. Evidence: no balance field in `prisma/schema.prisma`.

## Shifts and cash (screen 52)

- [ ] A manager plans shifts up to 14 days ahead; no double booking; drafts stay hidden until published; later changes are flagged. **built**. Evidence: `server/staff/shiftPlans.ts`, `staffE5.test.ts`.
- [ ] Till shift: open with a float, pay in / pay out, count and close; a short drawer needs a note. **built**. Evidence: `opsScreens.test.ts` (cash register and day close), `posSession.test.ts`.
- [ ] Shift handover slip and denomination count. **partly**: screens exist, no test found. Evidence: `staff/shifts/ShiftHandoverSlipModal.tsx`, `DenominationCalculator.tsx`.

## Pay and commission

- [ ] Choose the salesperson on a bill (for commission). **partly**: the till lets you pick one, but the choice is not saved with the sale, so nothing can be paid on it. Evidence: `pos/SalesPersonModal.tsx`, `PosTerminal.tsx` (local state only), no salesperson column on `Sale`.
- [ ] Salary, sales targets, incentive slabs and a monthly payslip. **partly**: the calculation exists and has a unit test, but no screen or stored salary data uses it. Evidence: `server/staff/staffPayroll.ts`, `src/test/remainingModules.test.ts`.

## For the Owner to decide

1. Should custom module access block the screens themselves (a server check), not just hide menu items?
2. Do you want the `PERMISSIONS.md` permission list, or are fixed roles enough for now?
3. Should the salesperson picked at the till be saved on the bill (needed for any commission)?
4. Are leave balances, an attendance report and payroll screens in scope? They are not built today; per the scope rules they need your OK first.
