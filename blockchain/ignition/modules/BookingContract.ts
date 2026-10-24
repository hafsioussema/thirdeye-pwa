import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

// Deploys BookingContract; the deployer becomes its owner (the app's account that registers contracts).
export default buildModule("BookingContractModule", (m) => {
  const bookingContract = m.contract("BookingContract");
  return { bookingContract };
});
