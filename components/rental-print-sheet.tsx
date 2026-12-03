import type {RentalRecord,CustomerRecord,MachineRecord} from '@/lib/domain';
import {rentalPurpose,rentalEndLabel} from '@/lib/rental';
import {formatDisplayDate} from '@/lib/utils';
import {RentalPrintButton} from '@/components/rental-print-button';
export function RentalPrintSheet({rental,customer,machine}:{rental:RentalRecord;customer:CustomerRecord|null;machine:MachineRecord|null}){
 const isBridge=rentalPurpose(rental)==='Overbrugging';
 return <article className="rental-print-sheet"><div className="rental-print-controls"><RentalPrintButton/></div><h2>HEFTRUCKS FRIESLAND</h2><h1>{isBridge?'Overbruggingsbon':'Verhuurbon'}</h1>{isBridge&&<p>Tijdelijke inzet van een vervangende machine bij de klant.</p>}<p>Bonnummer: {rental.id}</p><dl>
 <dt>Klant</dt><dd>{customer?.companyName}</dd><dt>Adres</dt><dd>{[customer?.address,customer?.city].filter(Boolean).join(', ')}</dd><dt>Contact</dt><dd>{[customer?.contactName,customer?.phone].filter(Boolean).join(' · ')}</dd>
 <dt>Machine</dt><dd>{machine?.brand} {machine?.model}</dd><dt>Intern nummer</dt><dd>{machine?.internalNumber||machine?.machineNumber||'—'}</dd><dt>Serienummer</dt><dd>{machine?.serialNumber||'—'}</dd>
 <dt>{isBridge?'Start overbrugging':'Start huurperiode'}</dt><dd>{formatDisplayDate(rental.startDate)}</dd><dt>{isBridge?'Einde overbrugging':'Einde huurperiode'}</dt><dd>{isBridge&&!rental.endDate?'Einddatum nog onbekend':rentalEndLabel(rental.endDate)}</dd><dt>Status</dt><dd>{rental.status==='completed'?'Afgerond':'Actief / gepland'}</dd><dt>{isBridge?'Afgesproken vergoeding':'Huurprijs'}</dt><dd>{rental.price||'—'}</dd>
 <dt>Brengen</dt><dd>{rental.transport?.delivery?'Transport door ons':'Eigen vervoer'}</dd><dt>Ophalen</dt><dd>{rental.transport?.collection?'Transport door ons':'Eigen vervoer'}</dd><dt>Transportadres</dt><dd>{rental.transport?.address||[customer?.address,customer?.city].filter(Boolean).join(', ')}</dd><dt>Transportinstructies</dt><dd>{rental.transport?.instructions||'—'}</dd></dl><p className="rental-signatures">Naam / handtekening klant: ____________________<br/><br/>Datum: ____________________</p></article>;
}
