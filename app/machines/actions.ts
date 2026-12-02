"use server";

import { redirect } from "next/navigation";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { requireActivityActor, requireMachineAssignmentActor } from "@/lib/auth";
import {
  addActivityLog,
  archiveMachine,
  assignMachineToCustomer,
  createMachine,
  ensureRentalStockCustomerId,
  getMachineArchiveLockDate,
  getMachineById,
  isMachineArchived,
  reassignMachineToCustomerForCleanup,
  setMachineCustomerLocation,
  setBatteryChargerLink,
  updateMachine
} from "@/lib/inspection-service";
import { getFormDefinition } from "@/lib/form-definitions";
import type { MachineType } from "@/lib/types";

function getMachinePayload(formData: FormData, machineType: MachineType) {
  const definition = getFormDefinition(machineType);
  const fieldValues = Object.fromEntries(
    definition.machineFields
      .filter(
        (field) =>
          !field.key.startsWith("customer_") &&
          field.key !== "inspection_date" &&
          field.key !== "machine_number"
      )
      .map((field) => [field.key, String(formData.get(field.key) || "")])
  );

  const brand =
    fieldValues.brand ||
    fieldValues.battery_brand ||
    fieldValues.charger_brand ||
    fieldValues.vehicle_brand ||
    String(formData.get("brand") || "");
  const model =
    fieldValues.model ||
    fieldValues.battery_type ||
    fieldValues.charger_type ||
    fieldValues.vehicle_type ||
    String(formData.get("model") || "");
  const serialNumber =
    fieldValues.serial_number ||
    fieldValues.battery_serial_number ||
    fieldValues.charger_serial_number ||
    fieldValues.vehicle_serial_number ||
    String(formData.get("serialNumber") || "");
  const buildYear =
    fieldValues.build_year ||
    fieldValues.vehicle_build_year ||
    String(formData.get("buildYear") || "");
  const internalNumber =
    fieldValues.internal_number ||
    fieldValues.battery_internal_number ||
    fieldValues.charger_internal_number ||
    fieldValues.vehicle_internal_number ||
    String(formData.get("internalNumber") || "");

  const details = Object.fromEntries(
    Object.entries(fieldValues).filter(
      ([key, value]) =>
        !["brand", "model", "serial_number", "build_year", "internal_number"].includes(key) &&
        value.trim()
    )
  );

  const skipMachineLink = String(formData.get("skip_machine_link") || "").trim() === "1";
  const linkedMachineId =
    String(formData.get("linked_machine_id") || "").trim() ||
    (skipMachineLink ? "" : String(formData.get("fallback_linked_machine_id") || "").trim());
  const customerLocationId = String(formData.get("customer_location_id") || "").trim();
  if (customerLocationId) {
    details.customer_location_id = customerLocationId;
  }

  return {
    brand,
    model,
    serialNumber,
    buildYear,
    internalNumber,
    details
  };
}

export async function createMachineAction(formData: FormData) {
  const actor = await requireActivityActor();
  const toStock = String(formData.get("toStock") || "") === "1";
  const machineType = String(formData.get("machineType") || "heftruck_reachtruck") as MachineType;
  const payload = getMachinePayload(formData, machineType);
  const skipMachineLink = String(formData.get("skip_machine_link") || "").trim() === "1";
  const linkedMachineId =
    String(formData.get("linked_machine_id") || "").trim() ||
    (skipMachineLink ? "" : String(formData.get("fallback_linked_machine_id") || "").trim());
  const linkedMachine =
    linkedMachineId ? await getMachineById(linkedMachineId, { includeArchived: true }) : null;
  const customerId = toStock
    ? await ensureRentalStockCustomerId()
    : machineType === "batterij_lader"
      ? linkedMachine?.customerId || (await ensureRentalStockCustomerId())
      : String(formData.get("customerId") || "");

  let id = "";
  try {
    if (
      machineType === "batterij_lader" &&
      linkedMachineId &&
      (!linkedMachine || linkedMachine.machineType === "batterij_lader" || isMachineArchived(linkedMachine))
    ) {
      throw new Error("Kies een bestaande, actieve truck om de batterij / lader aan te koppelen.");
    }

    id = await createMachine({
      customerId,
      machineType,
      brand: payload.brand,
      model: payload.model,
      serialNumber: payload.serialNumber,
      buildYear: payload.buildYear,
      internalNumber: payload.internalNumber,
      details: payload.details
    });
    if (machineType === "batterij_lader" && linkedMachineId) {
      await setBatteryChargerLink({
        batteryMachineId: id,
        linkedMachineId
      });
    }
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Machine opslaan is niet gelukt.";
    const params = new URLSearchParams();
    params.set("error", message);
    params.set("type", machineType);
    if (String(formData.get("customerId") || "")) {
      params.set("customerId", String(formData.get("customerId") || ""));
    }
    if (linkedMachineId) {
      params.set("linkedMachineId", linkedMachineId);
    }
    redirect(`/machines/nieuw?${params.toString()}` as Route);
  }

  await addActivityLog({
    actorId: actor.id,
    actorName: actor.name,
    actorEmail: actor.email,
    action: "machine.created",
    entityType: machineType,
    entityId: id,
    targetLabel:
      payload.internalNumber ||
      `${payload.brand} ${payload.model}`.trim() ||
      `Machine ${id}`,
    details: { customerId, toStock }
  });

  revalidatePath("/machines");
  revalidatePath("/klanten");
  revalidatePath("/keuringen/nieuw");
  revalidatePath("/verhuur");
  revalidatePath("/");
  redirect(`/machines/${id}?created=1`);
}

export async function updateMachineAction(formData: FormData) {
  const actor = await requireActivityActor();
  const id = String(formData.get("id") || "");
  const machineType = String(formData.get("machineType") || "heftruck_reachtruck") as MachineType;
  const payload = getMachinePayload(formData, machineType);

  let affectedInspectionIds: string[] = [];

  try {
    affectedInspectionIds = await updateMachine({
      id,
      machineType,
      brand: payload.brand,
      model: payload.model,
      serialNumber: payload.serialNumber,
      buildYear: payload.buildYear,
      internalNumber: payload.internalNumber,
      details: payload.details
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? encodeURIComponent(error.message)
        : encodeURIComponent("Machine opslaan is niet gelukt.");
    redirect(`/machines/${id}?error=${message}`);
  }

  revalidatePath("/machines");
  revalidatePath(`/machines/${id}`);
  revalidatePath("/keuringen");
  revalidatePath("/keuringen/nieuw");
  revalidatePath("/verhuur");
  revalidatePath("/");
  for (const inspectionId of affectedInspectionIds) {
    revalidatePath(`/keuringen/${inspectionId}`);
  }

  await addActivityLog({
    actorId: actor.id,
    actorName: actor.name,
    actorEmail: actor.email,
    action: "machine.updated",
    entityType: machineType,
    entityId: id,
    targetLabel:
      payload.internalNumber ||
      `${payload.brand} ${payload.model}`.trim() ||
      `Machine ${id}`
  });

  redirect(`/machines/${id}?saved=1`);
}

export async function assignMachineToCustomerAction(formData: FormData) {
  const actor = await requireMachineAssignmentActor();
  const machineId = String(formData.get("machineId") || "");
  const customerId = String(formData.get("customerId") || "");

  let affectedInspectionIds: string[] = [];

  try {
    affectedInspectionIds = await reassignMachineToCustomerForCleanup({
      machineId,
      customerId
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? encodeURIComponent(error.message)
        : encodeURIComponent("Machine koppelen is niet gelukt.");
    redirect(`/machines/${machineId}?error=${message}`);
  }

  revalidatePath("/machines");
  revalidatePath(`/machines/${machineId}`);
  revalidatePath("/klanten");
  revalidatePath("/keuringen");
  revalidatePath("/keuringen/nieuw");
  revalidatePath("/verhuur");
  for (const inspectionId of affectedInspectionIds) {
    revalidatePath(`/keuringen/${inspectionId}`);
  }

  await addActivityLog({
    actorId: actor.id,
    actorName: actor.name,
    actorEmail: actor.email,
    action: "machine.assigned",
    entityType: "machine",
    entityId: machineId,
    targetLabel: `Machine ${machineId}`,
    details: { customerId }
  });

  redirect(`/machines/${machineId}?assigned=1`);
}

export async function setMachineCustomerLocationAction(formData: FormData) {
  const actor = await requireActivityActor();
  const machineId = String(formData.get("machineId") || "");
  const customerLocationId = String(formData.get("customerLocationId") || "");

  try {
    await setMachineCustomerLocation({
      machineId,
      customerLocationId
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? encodeURIComponent(error.message)
        : encodeURIComponent("Locatie opslaan is niet gelukt.");
    redirect(`/machines/${machineId}?error=${message}`);
  }

  await addActivityLog({
    actorId: actor.id,
    actorName: actor.name,
    actorEmail: actor.email,
    action: "machine.location_updated",
    entityType: "machine",
    entityId: machineId,
    targetLabel: `Machine ${machineId}`,
    details: { customerLocationId: customerLocationId || null }
  });

  revalidatePath("/machines");
  revalidatePath(`/machines/${machineId}`);
  revalidatePath("/klanten");
  revalidatePath("/keuringen/nieuw");
  redirect(`/machines/${machineId}?saved=1`);
}

export async function assignMachineToStockAction(formData: FormData) {
  const actor = await requireMachineAssignmentActor();
  const machineId = String(formData.get("machineId") || "");
  if (!machineId) {
    return;
  }
  const archiveAfter = String(formData.get("archive_after") || "").trim() === "1";

  const stockCustomerId = await ensureRentalStockCustomerId();

  let affectedInspectionIds: string[] = [];

  try {
    affectedInspectionIds = await reassignMachineToCustomerForCleanup({
      machineId,
      customerId: stockCustomerId
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? encodeURIComponent(error.message)
        : encodeURIComponent("Machine terugzetten naar voorraad is niet gelukt.");
    redirect(`/machines/${machineId}?error=${message}`);
  }

  revalidatePath("/machines");
  revalidatePath(`/machines/${machineId}`);
  revalidatePath("/klanten");
  revalidatePath("/keuringen");
  revalidatePath("/keuringen/nieuw");
  revalidatePath("/verhuur");
  revalidatePath("/");
  for (const inspectionId of affectedInspectionIds) {
    revalidatePath(`/keuringen/${inspectionId}`);
  }

  if (archiveAfter) {
    await archiveMachine(machineId);
    await addActivityLog({
      actorId: actor.id,
      actorName: actor.name,
      actorEmail: actor.email,
      action: "machine.archived",
      entityType: "machine",
      entityId: machineId,
      targetLabel: `Machine ${machineId}`,
      details: { via: "detach_to_stock" }
    });
    revalidatePath("/machines");
    revalidatePath(`/machines/${machineId}`);
    redirect(`/machines/${machineId}?detachedArchived=1`);
  }

  await addActivityLog({
    actorId: actor.id,
    actorName: actor.name,
    actorEmail: actor.email,
    action: "machine.stocked",
    entityType: "machine",
    entityId: machineId,
    targetLabel: `Machine ${machineId}`
  });

  redirect(`/machines/${machineId}?detached=1`);
}

export async function saveBatteryChargerLinkAction(formData: FormData) {
  const actor = await requireActivityActor();
  const batteryMachineId = String(formData.get("batteryMachineId") || "");
  const removeLink = String(formData.get("remove_link") || "").trim() === "1";
  const archiveAfter = String(formData.get("archive_after") || "").trim() === "1";
  const linkedMachineId = removeLink ? "" : String(formData.get("linked_machine_id") || "").trim();
  const redirectTo =
    String(formData.get("redirectTo") || "").trim() || `/machines/${batteryMachineId}`;

  if (!batteryMachineId) {
    redirect(redirectTo as Route);
  }

  try {
    await setBatteryChargerLink({
      batteryMachineId,
      linkedMachineId: linkedMachineId || undefined
    });

    if (removeLink) {
      const stockCustomerId = await ensureRentalStockCustomerId();
      await assignMachineToCustomer({
        machineId: batteryMachineId,
        customerId: stockCustomerId
      });
      if (archiveAfter) {
        await archiveMachine(batteryMachineId);
      }
    }
  } catch (error) {
    const message =
      error instanceof Error
        ? encodeURIComponent(error.message)
        : encodeURIComponent("Batterij / lader koppelen is niet gelukt.");
    redirect(
      `${redirectTo}${redirectTo.includes("?") ? "&" : "?"}error=${message}` as Route
    );
  }

  revalidatePath("/machines");
  revalidatePath(`/machines/${batteryMachineId}`);
  if (linkedMachineId) {
    revalidatePath(`/machines/${linkedMachineId}`);
  }
  revalidatePath("/klanten");
  revalidatePath("/keuringen/nieuw");
  revalidatePath("/verhuur");

  await addActivityLog({
    actorId: actor.id,
    actorName: actor.name,
    actorEmail: actor.email,
    action: linkedMachineId
      ? "battery_lader.linked"
      : archiveAfter
        ? "battery_lader.archived"
        : "battery_lader.unlinked",
    entityType: "batterij_lader",
    entityId: batteryMachineId,
    targetLabel: `B/L ${batteryMachineId}`,
    details: { linkedMachineId: linkedMachineId || null }
  });

  redirect(
    `${redirectTo}${redirectTo.includes("?") ? "&" : "?"}${
      linkedMachineId
        ? "batteryLinked=1"
        : archiveAfter
          ? "detachedArchived=1"
          : "batteryUnlinked=1"
    }` as Route
  );
}

export async function archiveMachineAction(formData: FormData) {
  const actor = await requireActivityActor();
  const machineId = String(formData.get("machineId") || "");
  if (!machineId) {
    return;
  }

  await archiveMachine(machineId);
  await addActivityLog({
    actorId: actor.id,
    actorName: actor.name,
    actorEmail: actor.email,
    action: "machine.archived",
    entityType: "machine",
    entityId: machineId,
    targetLabel: `Machine ${machineId}`
  });
  revalidatePath("/machines");
  revalidatePath("/keuringen/nieuw");
  revalidatePath("/verhuur");
  revalidatePath("/");
  redirect("/machines?archived=1");
}

export async function unarchiveMachineAction(formData: FormData) {
  const actor = await requireActivityActor();
  const machineId = String(formData.get("machineId") || "");
  if (!machineId) {
    return;
  }

  const machine = await getMachineById(machineId, { includeArchived: true });
  if (!machine || !isMachineArchived(machine)) {
    redirect(`/machines/${machineId}`);
  }

  if ((getMachineArchiveLockDate(machine)?.getTime() ?? 0) <= Date.now()) {
    redirect(`/machines/${machineId}?error=${encodeURIComponent("Archiveren ongedaan maken is alleen binnen 7 dagen mogelijk.")}`);
  }

  const clearedDetails = Object.fromEntries(
    Object.entries(machine.configuration).filter(([key]) => key !== "__archivedAt")
  );

  await updateMachine({
    id: machine.id,
    machineType: machine.machineType,
    brand: machine.brand,
    model: machine.model,
    serialNumber: machine.serialNumber,
    buildYear: machine.buildYear,
    internalNumber: machine.internalNumber,
    details: clearedDetails
  });

  revalidatePath("/machines");
  revalidatePath(`/machines/${machineId}`);
  revalidatePath("/klanten");
  revalidatePath("/verhuur");
  revalidatePath("/");
  await addActivityLog({
    actorId: actor.id,
    actorName: actor.name,
    actorEmail: actor.email,
    action: "machine.unarchived",
    entityType: machine.machineType,
    entityId: machineId,
    targetLabel: machine.internalNumber || machine.machineNumber || `Machine ${machineId}`
  });
  redirect(`/machines/${machineId}?unarchived=1`);
}
