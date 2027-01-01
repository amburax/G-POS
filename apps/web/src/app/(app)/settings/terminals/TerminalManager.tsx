"use client";

import { useState, useEffect, useRef } from "react";
import { type PosDeviceView } from "@/server/pos/posDeviceQueries";
import { type PosDeviceStatus } from "@/server/pos/posDevice";
import { apiRequest } from "@/client/platform/apiClient";
import { formatDateTime } from "@/app/(app)/sales/formatDateTime";
import {
  Card,
  DataTable,
  Th,
  Td,
  StatusBadge,
  buttonClass,
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../_components/ui";

function formatStatus(status: PosDeviceStatus) {
  switch (status) {
    case "PENDING_ACTIVATION":
      return <StatusBadge tone="warning">Pending Activation</StatusBadge>;
    case "PAIRING_EXPIRED":
      return <StatusBadge tone="neutral">Pairing Expired</StatusBadge>;
    case "ACTIVE":
      return <StatusBadge tone="success">Active</StatusBadge>;
    case "DISABLED":
      return <StatusBadge tone="danger">Disabled</StatusBadge>;
  }
}

export function TerminalManager() {
  const [devices, setDevices] = useState<PosDeviceView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  
  // Dialog state
  const [disableTarget, setDisableTarget] = useState<PosDeviceView | null>(null);
  const [repairTarget, setRepairTarget] = useState<PosDeviceView | null>(null);
  const [repairSuccess, setRepairSuccess] = useState<{ code: string; device: string } | null>(null);

  const disableDialogRef = useRef<HTMLDialogElement>(null);
  const repairDialogRef = useRef<HTMLDialogElement>(null);
  const successDialogRef = useRef<HTMLDialogElement>(null);

  // `quiet` refreshes the list without the loading screen. After a change the result dialog (the new
  // pairing code) is open; swapping the page for "Loading…" unmounted it before anyone saw the code.
  const loadDevices = async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    setForbidden(false);
    const res = await apiRequest<{ devices: PosDeviceView[] }>("/api/v1/pos/devices");
    if (res.ok) {
      setDevices(res.data.devices);
    } else if (res.kind === "api" && res.status === 403) {
      setForbidden(true);
    } else {
      setError("Failed to load terminals.");
    }
    setLoading(false);
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadDevices();
  }, []);

  useEffect(() => {
    if (disableTarget) disableDialogRef.current?.showModal();
    else disableDialogRef.current?.close();
  }, [disableTarget]);

  useEffect(() => {
    if (repairTarget) repairDialogRef.current?.showModal();
    else repairDialogRef.current?.close();
  }, [repairTarget]);

  useEffect(() => {
    if (repairSuccess) successDialogRef.current?.showModal();
    else successDialogRef.current?.close();
  }, [repairSuccess]);

  const handleDisable = async () => {
    if (!disableTarget) return;
    setMutationError(null);
    setMutatingId(disableTarget.id);
    const res = await apiRequest(`/api/v1/pos/devices/${disableTarget.id}/disable`, { method: "POST" });
    setMutatingId(null);
    
    if (res.ok) {
      setDisableTarget(null);
      await loadDevices(true);
    } else {
      setMutationError(res.kind === "api" ? res.message : "Network error");
    }
  };

  const handleRepair = async () => {
    if (!repairTarget) return;
    setMutationError(null);
    setMutatingId(repairTarget.id);
    const res = await apiRequest<{ pairingCode: string }>(`/api/v1/pos/devices/${repairTarget.id}/re-pair`, { method: "POST" });
    setMutatingId(null);
    
    if (res.ok) {
      setRepairTarget(null);
      setRepairSuccess({ code: res.data.pairingCode, device: repairTarget.name });
      await loadDevices(true);
    } else {
      setMutationError(res.kind === "api" ? res.message : "Network error");
    }
  };

  /**
   * A terminal that was never paired, or whose code expired, gets a fresh code through the same two
   * audited steps the server already allows: disable (which voids any old code), then re-pair.
   */
  const handleNewCode = async (device: PosDeviceView) => {
    setMutationError(null);
    setMutatingId(device.id);
    const disabled = await apiRequest(`/api/v1/pos/devices/${device.id}/disable`, { method: "POST" });
    if (!disabled.ok) {
      setMutatingId(null);
      setMutationError(disabled.kind === "api" ? disabled.message : "Network error");
      return;
    }
    const res = await apiRequest<{ pairingCode: string }>(`/api/v1/pos/devices/${device.id}/re-pair`, { method: "POST" });
    setMutatingId(null);
    if (res.ok) {
      setRepairSuccess({ code: res.data.pairingCode, device: device.name });
    } else {
      setMutationError(res.kind === "api" ? res.message : "Network error");
    }
    await loadDevices(true);
  };

  if (loading) return <LoadingState label="Loading terminals..." />;
  if (forbidden) return <ErrorState title="Access Denied" description="You don't have permission to view POS terminals." />;
  if (error) return <ErrorState title="Error" description={error} action={<button onClick={() => void loadDevices()} className={buttonClass("secondary")}>Retry</button>} />;
  if (devices.length === 0) return <EmptyState title="No Terminals" description="There are no POS terminals registered to this store." />;

  const inactiveDevices = devices.filter(
    (d) => d.status === "PAIRING_EXPIRED" || d.status === "DISABLED",
  );
  const collapseInactive = inactiveDevices.length > 2;
  const visibleDevices = collapseInactive
    ? devices.filter((d) => d.status === "ACTIVE" || d.status === "PENDING_ACTIVATION")
    : devices;

  const renderDeviceRow = (device: PosDeviceView, secondaryActions = false) => (
    <tr key={device.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
      <Td className="font-medium text-slate-900">{device.name}</Td>
      <Td className="text-slate-500">{device.code}</Td>
      <Td>{formatStatus(device.status)}</Td>
      <Td className="text-slate-500">
        {device.lastSeenAt ? formatDateTime(new Date(device.lastSeenAt)) : "Never"}
      </Td>
      <Td align="right">
        <div className="flex justify-end gap-2">
          {device.status !== "DISABLED" && (
            <button
              type="button"
              className={buttonClass("secondary")}
              onClick={() => setDisableTarget(device)}
              disabled={mutatingId === device.id}
              aria-label={`Disable ${device.name}`}
            >
              {mutatingId === device.id ? "Disabling..." : "Disable"}
            </button>
          )}
          {(device.status === "PENDING_ACTIVATION" || device.status === "PAIRING_EXPIRED") && (
            <button
              type="button"
              className={buttonClass(
                secondaryActions || device.status === "PAIRING_EXPIRED" ? "secondary" : "primary",
              )}
              onClick={() => void handleNewCode(device)}
              disabled={mutatingId === device.id}
              aria-label={`New pairing code for ${device.name}`}
            >
              {mutatingId === device.id ? "Working..." : "New pairing code"}
            </button>
          )}
          {device.status === "DISABLED" && (
            <button
              type="button"
              className={buttonClass(secondaryActions ? "secondary" : "primary")}
              onClick={() => setRepairTarget(device)}
              disabled={mutatingId === device.id}
              aria-label={`Re-pair ${device.name}`}
            >
              {mutatingId === device.id ? "Working..." : "Re-pair"}
            </button>
          )}
        </div>
      </Td>
    </tr>
  );

  return (
    <div>
      <Card>
        {visibleDevices.length > 0 ? (
          <DataTable>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Code</Th>
                <Th>Status</Th>
                <Th>Last Seen</Th>
                <Th align="right">Actions</Th>
              </tr>
            </thead>
            <tbody>{visibleDevices.map((device) => renderDeviceRow(device, false))}</tbody>
          </DataTable>
        ) : (
          <p className="px-4 py-4 text-sm text-slate-600">
            No active or pending terminals in this store. Open the list below to re-pair an expired terminal.
          </p>
        )}
        {collapseInactive && (
          <details className="border-t border-slate-200 bg-slate-50/50">
            <summary className="cursor-pointer px-4 py-3 text-xs font-semibold text-slate-600 hover:text-slate-900">
              Expired &amp; disabled terminals ({inactiveDevices.length})
            </summary>
            <div className="border-t border-slate-200 bg-white">
              <DataTable>
                <thead>
                  <tr>
                    <Th>Name</Th>
                    <Th>Code</Th>
                    <Th>Status</Th>
                    <Th>Last Seen</Th>
                    <Th align="right">Actions</Th>
                  </tr>
                </thead>
                <tbody>{inactiveDevices.map((device) => renderDeviceRow(device, true))}</tbody>
              </DataTable>
            </div>
          </details>
        )}
      </Card>

      <dialog ref={disableDialogRef} className="rounded-xl border border-slate-200 p-6 shadow-xl backdrop:bg-slate-900/50 open:animate-in open:fade-in open:zoom-in-95" onClose={() => { setDisableTarget(null); setMutationError(null); }}>
        <h2 className="text-lg font-semibold text-slate-900">Disable Terminal</h2>
        <p className="mt-2 max-w-sm text-sm text-slate-600">
          Are you sure you want to disable <strong>{disableTarget?.name}</strong>? 
          This will prevent the terminal from starting or continuing sales.
        </p>
        {mutationError && (
          <div className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700">
            {mutationError}
          </div>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" className={buttonClass("ghost")} onClick={() => { setDisableTarget(null); setMutationError(null); }} disabled={mutatingId !== null}>Cancel</button>
          <button type="button" className={buttonClass("primary")} onClick={handleDisable} disabled={mutatingId !== null}>
            {mutatingId !== null ? "Disabling..." : "Confirm Disable"}
          </button>
        </div>
      </dialog>

      <dialog ref={repairDialogRef} className="rounded-xl border border-slate-200 p-6 shadow-xl backdrop:bg-slate-900/50 open:animate-in open:fade-in open:zoom-in-95" onClose={() => { setRepairTarget(null); setMutationError(null); }}>
        <h2 className="text-lg font-semibold text-slate-900">Re-pair Terminal</h2>
        <p className="mt-2 max-w-sm text-sm text-slate-600">
          Are you sure you want to re-pair <strong>{repairTarget?.name}</strong>? 
          The existing terminal credential will be invalidated and physical pairing will be required again.
        </p>
        {mutationError && (
          <div className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700">
            {mutationError}
          </div>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" className={buttonClass("secondary")} onClick={() => { setRepairTarget(null); setMutationError(null); }} disabled={mutatingId !== null}>Cancel</button>
          <button type="button" className={buttonClass("primary")} onClick={handleRepair} disabled={mutatingId !== null}>
            {mutatingId !== null ? "Working..." : "Confirm Re-pair"}
          </button>
        </div>
      </dialog>

      <dialog ref={successDialogRef} className="rounded-xl border border-slate-200 p-6 shadow-xl backdrop:bg-slate-900/50 open:animate-in open:fade-in open:zoom-in-95" onClose={() => setRepairSuccess(null)}>
        <h2 className="text-lg font-semibold text-slate-900">Terminal Ready to Pair</h2>
        <p className="mt-2 max-w-sm text-sm text-slate-600">
          The terminal <strong>{repairSuccess?.device}</strong> has been successfully prepared for pairing. 
          Enter this code on the device to activate it:
        </p>
        <div className="mt-4 rounded-lg bg-slate-50 p-4 text-center">
          <span className="text-2xl font-mono font-bold tracking-widest text-slate-900">{repairSuccess?.code}</span>
        </div>
        <div className="mt-6 flex justify-end">
          <button type="button" className={buttonClass("primary")} onClick={() => setRepairSuccess(null)}>Done</button>
        </div>
      </dialog>
    </div>
  );
}
