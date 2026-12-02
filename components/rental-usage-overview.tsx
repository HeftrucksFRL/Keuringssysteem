import Link from 'next/link';
import type {RentalRecord,CustomerRecord,MachineRecord} from '@/lib/domain';
import {rentalUsageDetails,rentalPurpose} from '@/lib/rental';
import './rental-usage-overview.css';
export function RentalUsageOverview({rentals,customers,machines,kind}:{rentals:RentalRecord[];customers:CustomerRecord[];machines:MachineRecord[];kind?:string}){
 const byCustomer=new Map(customers.map(c=>[c.id,c])),byMachine=new Map(machines.map(m=>[m.id,m]));
 return <section className="rental-usage-overview" aria-label="Machines in gebruik"><h3>{kind==='overbrugging'?'Machines in overbrugging':kind==='verhuur'?'Machines in verhuur':'Machines in gebruik'} ({rentals.length})</h3>{!rentals.length?<p>Geen machines in deze selectie.</p>:rentals.map(rental=>{
 const row=rentalUsageDetails(rental,byCustomer.get(rental.customerId),byMachine.get(rental.machineId));
 return <article className="rental-usage-card" key={rental.id}><header><h4><Link href={{pathname:'/machines/'+rental.machineId}}>{row.name} {row.type}</Link></h4><span>{rentalPurpose(rental)}</span></header><dl>{[['Naam / merk',row.name],['Type',row.type],['Intern nummer',row.internalNumber],['Serienummer',row.serialNumber],['Klant',row.customer],['Locatie / afleveradres',row.location]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{label==='Klant'?<Link href={{pathname:'/klanten/'+rental.customerId}}>{value}</Link>:value}</dd></div>)}</dl><Link className="button-secondary" href={{pathname:'/verhuur/'+rental.id+'/print'}} target="_blank">Bon afdrukken</Link></article>;
 })}</section>;
}
