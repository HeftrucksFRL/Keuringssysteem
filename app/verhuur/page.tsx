import { rentalPhase, rentalEndLabel, rentalPurpose } from "@/lib/rental";
import Link from "next/link";
import {RentalForm,RentalCompletionForm,RentalDetailsForm} from "@/components/rental-form";
import {RentalUsageOverview} from '@/components/rental-usage-overview';
import { RentalStockList } from "@/components/rental-stock-list";
import {
  getCustomerDisplayName,
  getRentalStockMachines,
  getRentals,
  getVisibleCustomers,
  getMachineSummaries,
  getCustomerSummaries,
  stockOwnerLabel
} from "@/lib/inspection-service";
import { formatDisplayDate } from "@/lib/utils";



function phaseLabel(phase: ReturnType<typeof rentalPhase>) {
  if (phase === "active") return "Actief";
  if (phase === "upcoming") return "Komend";
  return "Afgerond";
}

function statusBadgeStyle(phase: ReturnType<typeof rentalPhase>) {
  if (phase === "active") {
    return { background: "#dff6ec", color: "#0d8d59" };
  }
  if (phase === "upcoming") {
    return { background: "#e6f0ff", color: "#175cd3" };
  }
  return { background: "#f2f4f7", color: "#344054" };
}

function formatMonthLabel(monthKey: string) {
  const [year, month] = monthKey.split("-");
  const parsedYear = Number(year);
  const parsedMonth = Number(month);

  if (!parsedYear || !parsedMonth) {
    return monthKey;
  }

  return new Intl.DateTimeFormat("nl-NL", {
    month: "long",
    year: "numeric"
  }).format(new Date(parsedYear, parsedMonth - 1, 1));
}

function rentalMonthKey(rental: { startDate: string; endDate: string; status: "active" | "completed" }) {
  const phase = rentalPhase(rental);
  const anchor = phase === "completed" ? rental.endDate : rental.startDate;
  return anchor?.slice(0, 7) || "Onbekend";
}

function groupRentalsByYearAndMonth<
  TRental extends { startDate: string; endDate: string; status: "active" | "completed" }
>(rentals: TRental[]) {
  const yearMap = new Map<string, Map<string, TRental[]>>();

  rentals.forEach((rental) => {
    const monthKey = rentalMonthKey(rental);
    const yearKey = monthKey.slice(0, 4) || "Onbekend";

    if (!yearMap.has(yearKey)) {
      yearMap.set(yearKey, new Map<string, TRental[]>());
    }

    const monthMap = yearMap.get(yearKey)!;
    const rows = monthMap.get(monthKey) ?? [];
    rows.push(rental);
    monthMap.set(monthKey, rows);
  });

  return Array.from(yearMap.entries())
    .sort(([left], [right]) => right.localeCompare(left, "nl"))
    .map(([year, monthMap]) => ({
      year,
      months: Array.from(monthMap.entries())
        .sort(([left], [right]) => right.localeCompare(left, "nl"))
        .map(([monthKey, rows]) => ({
          monthKey,
          monthLabel: formatMonthLabel(monthKey),
          rows
        }))
    }));
}

export default async function RentalsPage({
  searchParams
}: {
  searchParams?: Promise<{ rented?: string; returned?: string; error?: string; phase?: string; updated?: string; kind?: string }>;
}) {
  const query = await searchParams;
  const [rentals, customers, stockMachines] = await Promise.all([
    getRentals(),
    getVisibleCustomers(),
    getRentalStockMachines()
  ]);

  const [rentedMachines,rentalCustomers]=await Promise.all([getMachineSummaries({ids:[...new Set(rentals.map(r=>r.machineId))],includeArchived:true}),getCustomerSummaries({ids:[...new Set(rentals.map(r=>r.customerId))]})]);
  const machineById = new Map([...stockMachines,...rentedMachines].map((machine) => [machine.id, machine]));
  const customerById = new Map([...customers,...rentalCustomers].map((customer) => [customer.id, customer]));

  const selectedRentals=rentals.filter(r=>!query?.kind||query.kind==="all"||(query.kind==="overbrugging"?rentalPurpose(r)==="Overbrugging":rentalPurpose(r)==="Verhuur"));
  const groups = {
    active: selectedRentals.filter((rental) => rentalPhase(rental) === "active"),
    upcoming: selectedRentals.filter((rental) => rentalPhase(rental) === "upcoming"),
    completed: selectedRentals.filter((rental) => rentalPhase(rental) === "completed")
  };

  const visibleGroups =
    query?.phase === "active"
      ? [{ key: "active", title: "Actieve verhuur", rows: groups.active }]
      : query?.phase === "upcoming"
        ? [{ key: "upcoming", title: "Komende verhuur", rows: groups.upcoming }]
        : query?.phase === "completed"
          ? [{ key: "completed", title: "Afgeronde verhuur", rows: groups.completed }]
          : [
              { key: "active", title: "Actieve verhuur", rows: groups.active },
              { key: "upcoming", title: "Komende verhuur", rows: groups.upcoming },
              { key: "completed", title: "Afgeronde verhuur", rows: groups.completed }
            ];

  return (
    <section className="panel">
      <div className="eyebrow">Verhuur</div>
      <h1>Verhuur</h1>
      <p className="muted">
        Beheer hier de voorraadmachines van Heftrucks Friesland en zet ze direct in verhuur.
      </p>
      {query?.updated ? <p className="form-message success">Verhuur en transport opgeslagen.</p> : null}
      {query?.rented ? <p className="form-message success">Verhuur gestart.</p> : null}
      {query?.returned ? <p className="form-message success">Verhuur afgerond.</p> : null}
      {query?.error ? <p className="form-message error">{query.error}</p> : null}

      <section className="panel" style={{marginTop:"1rem"}}><h2>Machines in gebruik</h2><div className="actions"><Link className="button-secondary" href="/verhuur?phase=active&kind=verhuur">In verhuur ({rentals.filter(r=>rentalPhase(r)==='active'&&rentalPurpose(r)==='Verhuur').length})</Link><Link className="button-secondary" href="/verhuur?phase=active&kind=overbrugging">In overbrugging ({rentals.filter(r=>rentalPhase(r)==='active'&&rentalPurpose(r)==='Overbrugging').length})</Link><Link className="button-secondary" href="/verhuur?phase=all">Alle inzet</Link></div>{query?.phase==='active'&&<RentalUsageOverview rentals={groups.active} customers={[...customers,...rentalCustomers]} machines={[...stockMachines,...rentedMachines]} kind={query?.kind}/>}</section>
      <section className="panel" style={{ marginTop: "1rem" }}>
        <div className="eyebrow">Nieuwe verhuur</div>
        <div className="form-block">
          <RentalForm customers={customers} stockMachines={stockMachines}/>
        </div>
      </section>

      <section style={{ marginTop: "1rem" }}>
        <div className="eyebrow">Voorraad</div>
        <RentalStockList
          customers={customers}
          rentals={rentals}
          stockMachines={stockMachines}
          stockOwnerLabel={stockOwnerLabel()}
        />
      </section>

      {visibleGroups.map((group, groupIndex) => {
        const archiveGroups = groupRentalsByYearAndMonth(group.rows);

        return (
          <section key={group.key} style={{ marginTop: "1rem" }}>
            <div className="eyebrow">{group.title}</div>
            {group.rows.length === 0 ? (
              <div className="dataset-list" style={{ marginTop: "0.75rem" }}>
                <div className="dataset-row compact-overview-row">
                  <strong>Geen verhuur</strong>
                  <span className="compact-overview-detail">
                    Hier verschijnen straks de relevante verhuurregels.
                  </span>
                  <span />
                </div>
              </div>
            ) : (
              <div className="archive-stack" style={{ marginTop: "0.75rem" }}>
                {archiveGroups.map((yearGroup) => (
                  <details
                    className="archive-folder archive-year-folder"
                    key={`${group.key}-${yearGroup.year}`}
                    open={Boolean(query?.phase)}
                  >
                    <summary className="archive-summary">
                      <span className="archive-summary-main">
                        <strong>{yearGroup.year}</strong>
                        <span className="archive-summary-meta">
                          {yearGroup.months.reduce((count, month) => count + month.rows.length, 0)}{" "}
                          verhuurregels
                        </span>
                      </span>
                      <span className="archive-summary-meta">
                        {yearGroup.months.length} maanden
                      </span>
                    </summary>
                    <div className="archive-folder-content">
                      {yearGroup.months.map((monthGroup) => (
                        <details
                          className="archive-folder archive-month-folder"
                          key={monthGroup.monthKey}
                          open={Boolean(query?.phase)}
                        >
                          <summary className="archive-summary">
                            <span className="archive-summary-main">
                              <strong>{monthGroup.monthLabel}</strong>
                              <span className="archive-summary-meta">
                                {monthGroup.rows.length} verhuurregels
                              </span>
                            </span>
                          </summary>
                          <div className="archive-folder-content">
                            <div className="dataset-list">
                              {monthGroup.rows.map((rental) => {
                                const machine = machineById.get(rental.machineId);
                                const customer = customerById.get(rental.customerId) ?? null;
                                const phase = rentalPhase(rental);
                                const machineLabel =
                                  [machine?.brand, machine?.model].filter(Boolean).join(" ") ||
                                  machine?.machineNumber ||
                                  "Machine";
                                const machineNumber =
                                  machine?.internalNumber || machine?.machineNumber || "-";
                                const detailLine = [
                                  rentalPurpose(rental),
                                  getCustomerDisplayName(customer),
                                  machineNumber,
                                  `${formatDisplayDate(rental.startDate)} t/m ${rentalEndLabel(rental.endDate)}`,
                                  rental.price || ""
                                ]
                                  .filter(Boolean)
                                  .join(" | ");

                                return (
                                  <div
                                    className="dataset-row compact-overview-row"
                                    key={rental.id}
                                    style={
                                      phase === "active"
                                        ? { background: "#ecfdf3", borderColor: "#abefc6" }
                                        : undefined
                                    }
                                  >
                                    <strong id={`rental-${rental.id}`}>{machineLabel}</strong>
                                    <span className="compact-overview-detail">{detailLine}</span>
                                    <div className="compact-overview-actions">
                                      <span className="badge" style={statusBadgeStyle(phase)}>
                                        {phaseLabel(phase)}
                                      </span>
                                      <Link className="button-secondary" href={{pathname:`/verhuur/${rental.id}/print`}} target="_blank">Bon afdrukken</Link>
                                      <Link className="button-secondary" href={`/machines/${rental.machineId}`}>
                                        Machine
                                      </Link>
                                      <Link className="button-secondary" href={`/klanten/${rental.customerId}`}>
                                        Klant
                                      </Link>
                                    </div>
                                    {phase!=='completed'&&<div className="rental-details"><details><summary>Periode & transport bewerken</summary><RentalDetailsForm rental={rental}/><Link href="/planning/transport" className="button-secondary">Transportplanning openen</Link></details><details><summary>{rentalPurpose(rental)} afsluiten</summary><RentalCompletionForm rental={rental}/></details></div>}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </details>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </section>
  );
}
