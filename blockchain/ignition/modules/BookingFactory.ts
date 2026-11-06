import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

// Deploys BookingFactory (which deploys the StandAgreement implementation itself). The deployer becomes its owner:
// the app's account that creates one StandAgreement per stand rental and relays the signatures.
export default buildModule("BookingFactoryModule", (m) => {
  const bookingFactory = m.contract("BookingFactory");
  return { bookingFactory };
});
