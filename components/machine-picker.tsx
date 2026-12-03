"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatMachineKindBrandType, getMachineKindLabel } from "@/lib/machine-presentation";
import type { MachineRecord } from "@/lib/domain";

interface MachinePickerProps {
  machines: MachineRecord[];
  name?: string;
  label?: string;
  defaultMachineId?: string;
  placeholder?: string;
  required?: boolean;
  searchOnly?: boolean;
  onSelectedMachineChange?: (machine: MachineRecord | null) => void;
}

function machineSearchText(machine: MachineRecord) {
  return [
    machine.internalNumber,
    machine.machineNumber,
    machine.brand,
    machine.model,
    machine.serialNumber,
    machine.configuration.vehicle_internal_number,
    machine.configuration.vehicle_serial_number,
    machine.configuration.battery_internal_number,
    machine.configuration.battery_serial_number,
    machine.configuration.charger_internal_number,
    machine.configuration.charger_serial_number
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function machineLabel(machine: MachineRecord) {
  if (machine.machineType === "batterij_lader" || machine.machineType === "stellingmateriaal") {
    return formatMachineKindBrandType(machine);
  }

  return `${[machine.brand, machine.model].filter(Boolean).join(" ") || "Machine"} - ${
    machine.internalNumber || machine.machineNumber || "-"
  }`;
}

function machineHint(machine: MachineRecord) {
  if (machine.machineType === "batterij_lader") {
    return getMachineKindLabel(machine);
  }

  return machine.serialNumber || "-";
}

export function MachinePicker({
  machines,
  name = "linked_machine_id",
  label = "Machine",
  defaultMachineId = "",
  placeholder = "Zoek op intern nummer of serienummer",
  required = false,
  searchOnly = false,
  onSelectedMachineChange
}: MachinePickerProps) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(defaultMachineId);
  const [open, setOpen] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);

  const selectedMachine = useMemo(
    () => machines.find((machine) => machine.id === selectedId) ?? null,
    [machines, selectedId]
  );

  useEffect(() => {
    if (selectedMachine) {
      setQuery(machineLabel(selectedMachine));
    } else if (!defaultMachineId && !searchOnly) {
      setQuery("");
    }
  }, [defaultMachineId, selectedMachine, searchOnly]);

  useEffect(() => {
    searchInput.current?.setCustomValidity(searchOnly && required && !selectedMachine
      ? "Kies een voorraadmachine uit de suggesties." : "");
  }, [searchOnly, required, selectedMachine]);

  useEffect(() => {
    onSelectedMachineChange?.(selectedMachine);
  }, [onSelectedMachineChange, selectedMachine]);

  const filteredMachines = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return searchOnly ? [] : machines.slice(0, 8);
    }

    return machines
      .filter((machine) => searchOnly
        ? machineSearchText(machine).replace(/\s+/g, " ").includes(needle.replace(/\s+/g, " "))
        : machineSearchText(machine).includes(needle))
      .slice(0, 8);
  }, [machines, query, searchOnly]);

  return (
    <div className="field autocomplete" onBlur={(event) => {
      if (searchOnly && !event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
    }}>
      <label htmlFor={`${name}-picker`}>{label}</label>
      <input
        ref={searchInput}
        id={`${name}-picker`}
        autoComplete="off"
        required={searchOnly && required}
        role="combobox"
        aria-controls={`${name}-suggestions`}
        aria-expanded={open && filteredMachines.length > 0 && (!searchOnly || !selectedMachine)}
        aria-autocomplete="list"
        placeholder={placeholder}
        value={query}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (searchOnly && event.key === "Escape") setOpen(false);
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setSelectedId("");
          setOpen(true);
        }}
      />
      <input type="hidden" name={name} value={selectedId} required={required} />
      {open && filteredMachines.length > 0 && (!searchOnly || !selectedMachine) ? (
        <div className="autocomplete-menu" id={`${name}-suggestions`}>
          {filteredMachines.map((machine) => (
            <button
              className="autocomplete-item"
              key={machine.id}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setSelectedId(machine.id);
                setQuery(machineLabel(machine));
                setOpen(false);
              }}
            >
              <strong>{machineLabel(machine)}</strong>
              <span>{machineHint(machine)}</span>
            </button>
          ))}
        </div>
      ) : null}
      {searchOnly && open && query.trim() && !selectedMachine && !filteredMachines.length ? (
        <p className="muted" role="status">Geen voorraadmachines gevonden. Probeer een ander merk, type of nummer.</p>
      ) : null}
      {selectedMachine ? (
        <div className="selected-summary">
          <strong>{searchOnly ? "Gekozen voorraadmachine" : "Gekoppeld"}</strong>
          <span>{machineLabel(selectedMachine)}</span>
        </div>
      ) : null}
    </div>
  );
}
