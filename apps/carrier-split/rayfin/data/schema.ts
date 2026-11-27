import { AllocationRun } from './AllocationRun.js';
import { AppMarker } from './AppMarker.js';
import { Carrier } from './Carrier.js';
import { Commitment } from './Commitment.js';
import { Person } from './Person.js';
import { RateCard } from './RateCard.js';
import { Shipment } from './Shipment.js';

export type AppSchema = {
  Person: Person;
  AppMarker: AppMarker;
  Carrier: Carrier;
  RateCard: RateCard;
  Commitment: Commitment;
  Shipment: Shipment;
  AllocationRun: AllocationRun;
};

export const schema = [Person, AppMarker, Carrier, RateCard, Commitment, Shipment, AllocationRun];
