import {notFound} from 'next/navigation';
import {getRentalById,getCustomerById,getMachineById} from '@/lib/inspection-service';
import {RentalPrintSheet} from '@/components/rental-print-sheet';
import './print.css';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{id:string}>}){
 const {id}=await params;const rental=await getRentalById(id);if(!rental)notFound();
 const [customer,machine]=await Promise.all([getCustomerById(rental.customerId),getMachineById(rental.machineId,{includeArchived:true})]);
 return <RentalPrintSheet rental={rental} customer={customer} machine={machine}/>;
}
