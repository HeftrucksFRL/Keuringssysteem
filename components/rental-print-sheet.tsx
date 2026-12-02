import type {RentalRecord,CustomerRecord,MachineRecord} from '@/lib/domain';
import {rentalPurpose,rentalEndLabel} from '@/lib/rental';
import {formatDisplayDate} from '@/lib/utils';
import {RentalPrintButton} from '@/components/rental-print-button';
export function RentalPrintSheet({rental,customer,machine}:{rental:RentalRecord;customer:CustomerRecord|null;machine:MachineRecord|null}){
 return <article className="rental-print-sheet"><div className="rental-print-controls"><RentalPrintButton/></div><h2>HEFTRUCKS FRIESLAND</h2><h1>{rentalPurpose(rental)==='Overbrugging'?'Overbruggingsbon':'Verhuurbon'}</h1><p>Bonnummer: {rental.id}</p><dl>
 <dt>Klant</dt><dd>{customer?.companyName}</dd><dt>Adres</dt><dd>{[customer?.address,customer?.city].filter(Boolean).join(', ')}</dd><dt>Contact</dt><dd>{[customer?.contactName,customer?.phone].filter(Boolean).join(' · ')}</dd>
 <dt>Machine</dt><dd>{machine?.brand} {machine?.model}</dd><dt>Intern nummer</dt><dd>{machine?.internalNumber||machine?.machineNumber||'—'}</dd><dt>Serienummer</dt><dd>{machine?.serialNumber||'—'}</dd>
 <dt>Startdatum</dt><dd>{formatDisplayDate(rental.startDate)}</dd><dt>Einddatum</dt><dd>{rentalEndLabel(rental.endDate)}</dd><dt>Status</dt><dd>{rental.status==='completed'?'Afgerond':'Actief / gepland'}</dd><dt>Prijs</dt><dd>{rental.price||'—'}</dd>
 <dt>Brengen</dt><dd>{rental.transport?.delivery?'Transport door ons':'Eigen vervoer'}</dd><dt>Ophalen</dt><dd>{rental.transport?.collection?'Transport door ons':'Eigen vervoer'}</dd><dt>Transportadres</dt><dd>{rental.transport?.address||[customer?.address,customer?.city].filter(Boolean).join(', ')}</dd><dt>Transportinstructies</dt><dd>{rental.transport?.instructions||'—'}</dd></dl><p className="rental-signatures">Naam / handtekening klant: ____________________<br/><br/>Datum: ____________________</p></article>;
}
