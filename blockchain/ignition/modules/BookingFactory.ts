import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

// Deploys BookingFactory (which deploys the StandAgreement implementation and the RentalCard collection itself). The
// deployer becomes its owner: the app's account that creates one StandAgreement per stand rental and relays the
// signatures. `depositAmount` is the hypermarket's deposit per rental, in the chain's native unit: wei on Sepolia
// (default 0.001 ETH), tinybar on Hedera (1 HBAR = 100000000). Per network: ignition/parameters/*.json.
export default buildModule("BookingFactoryModule", (m) => {
  const depositAmount = m.getParameter("depositAmount", 1_000_000_000_000_000n);
  const bookingFactory = m.contract("BookingFactory", [depositAmount]);
  return { bookingFactory };
});
