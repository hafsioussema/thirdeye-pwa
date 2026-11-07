// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @dev What a card needs to know about its rental (StandAgreement's public views; enums come back as uint8).
interface IRentalAgreement {
    function status() external view returns (uint8);
    function depositState() external view returns (uint8);
    function startsAt() external view returns (uint64);
    function endsAt() external view returns (uint64);
}

/// @dev Only the rentals the factory created may mint their card.
interface IAgreementRegistry {
    function isAgreement(address agreement) external view returns (bool);
}

/// @title The collection card of a stand rental (ThirdEye, Campaigns module).
/// @notice One NFT per rental, minted to the brand's wallet by the rental's own StandAgreement once it is complete
/// (both signatures and the hypermarket's deposit). Its picture is drawn here, on chain, from the rental's live state:
/// its color and label follow the rental (pending, active, ended, cancelled), so the card changes by itself.
/// Nothing personal is on it: a short id, the dates and the status only.
contract RentalCard is ERC721 {
    using Strings for uint256;

    /// @notice The BookingFactory that deployed this collection.
    IAgreementRegistry public immutable factory;
    /// @notice The StandAgreement behind each card (tokenId = uint256(agreementId)).
    mapping(uint256 tokenId => address agreement) public agreementOf;

    error NotAnAgreement(address caller);

    constructor(address factory_) ERC721("ThirdEye Stand Rentals", "TESR") {
        factory = IAgreementRegistry(factory_);
    }

    /// @notice Mints the card of the calling rental. Only a StandAgreement created by the factory can call it, once.
    function mint(address to, uint256 tokenId) external {
        if (!factory.isAgreement(msg.sender)) revert NotAnAgreement(msg.sender);
        agreementOf[tokenId] = msg.sender;
        _mint(to, tokenId); // _mint, not _safeMint: a brand's wallet is an account, and a refusing receiver must not block the rental
    }

    /// @notice The card's metadata (JSON) with its SVG picture, both built on chain, as data: URIs.
    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        IRentalAgreement a = IRentalAgreement(agreementOf[tokenId]);
        uint8 s = a.status();
        string memory from = _date(a.startsAt());
        string memory to = _date(a.endsAt() - 1); // endsAt is the end of the last day
        string memory image = Base64.encode(bytes(_svg(tokenId, s, a.depositState(), from, to)));
        string memory json = string.concat(
            '{"name":"Location de stand ', _shortId(tokenId),
            unicode'","description":"Contrat de location d\'un stand signé sur la blockchain par une marque et un hypermarché (ThirdEye).",',
            '"attributes":[{"trait_type":"Statut","value":"', _statusLabel(s),
            unicode'"},{"trait_type":"Début","value":"', from,
            '"},{"trait_type":"Fin","value":"', to,
            '"}],"image":"data:image/svg+xml;base64,', image, '"}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    // ---- the picture ----

    function _svg(uint256 tokenId, uint8 s, uint8 deposit, string memory from, string memory to) private pure returns (string memory) {
        string memory color = _statusColor(s);
        return string.concat(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 350 500" font-family="Helvetica,Arial,sans-serif">',
            '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#111827"/><stop offset="1" stop-color="', color, '"/></linearGradient></defs>',
            '<rect width="350" height="500" rx="24" fill="url(#g)"/>',
            '<rect x="16" y="16" width="318" height="468" rx="16" fill="none" stroke="#fff" stroke-opacity=".25"/>',
            '<text x="32" y="64" fill="#fff" font-size="26" font-weight="700">ThirdEye</text>',
            '<text x="32" y="90" fill="#fff" fill-opacity=".7" font-size="12" letter-spacing="3">LOCATION DE STAND</text>',
            _stand(),
            '<text x="175" y="300" text-anchor="middle" fill="#fff" font-size="18" font-family="monospace">', _shortId(tokenId), '</text>',
            _details(from, to, deposit),
            '<rect x="32" y="424" width="150" height="36" rx="18" fill="', color, '"/>',
            '<text x="107" y="447" text-anchor="middle" fill="#fff" font-size="15" font-weight="700">', _statusLabel(s), '</text>',
            '</svg>'
        );
    }

    /// @dev A little market stand: an awning over a counter.
    function _stand() private pure returns (string memory) {
        return string.concat(
            '<circle cx="175" cy="200" r="72" fill="#fff" fill-opacity=".08"/>',
            '<path d="M120 170h110l-12 28H132z" fill="#fff" fill-opacity=".9"/>',
            '<path d="M132 198h18v10h-18zM168 198h18v10h-18zM204 198h14v10h-14z" fill="#fff" fill-opacity=".55"/>',
            '<rect x="136" y="212" width="78" height="44" rx="4" fill="#fff" fill-opacity=".45"/>'
        );
    }

    function _details(string memory from, string memory to, uint8 deposit) private pure returns (string memory) {
        return string.concat(
            '<text x="32" y="350" fill="#fff" font-size="16">Du ', from, '</text>',
            '<text x="32" y="376" fill="#fff" font-size="16">au ', to, '</text>',
            '<text x="32" y="404" fill="#fff" fill-opacity=".75" font-size="13">', _depositLabel(deposit), '</text>'
        );
    }

    /// @dev StandAgreement.Status: Pending, Active, Ended, Cancelled.
    function _statusLabel(uint8 s) private pure returns (string memory) {
        if (s == 1) return "Active";
        if (s == 2) return unicode"Terminée";
        if (s == 3) return unicode"Annulée";
        return "En attente";
    }

    function _statusColor(uint8 s) private pure returns (string memory) {
        if (s == 1) return "#16a34a";
        if (s == 2) return "#64748b";
        if (s == 3) return "#dc2626";
        return "#d97706";
    }

    /// @dev StandAgreement.DepositState: None, Held, Refunded, Forfeited, Released.
    function _depositLabel(uint8 d) private pure returns (string memory) {
        if (d == 1) return unicode"Caution déposée par l'hypermarché";
        if (d == 2 || d == 4) return unicode"Caution rendue à l'hypermarché";
        if (d == 3) return unicode"Caution versée à la marque";
        return "Sans caution";
    }

    /// @dev "#1A2B3C4D": the first 4 bytes of the agreement id, enough to tell cards apart.
    function _shortId(uint256 tokenId) private pure returns (string memory) {
        return string.concat("#", _hex8(tokenId >> 224));
    }

    function _hex8(uint256 v) private pure returns (string memory) {
        bytes memory out = new bytes(8);
        bytes16 digits = "0123456789ABCDEF";
        for (uint256 i = 8; i > 0; i--) {
            out[i - 1] = digits[v & 0xf];
            v >>= 4;
        }
        return string(out);
    }

    /// @dev A UTC timestamp as DD/MM/YYYY (days-to-civil, H. Hinnant's algorithm).
    function _date(uint256 ts) private pure returns (string memory) {
        uint256 z = ts / 86400 + 719468;
        uint256 era = z / 146097;
        uint256 doe = z - era * 146097;
        uint256 yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
        uint256 doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        uint256 mp = (5 * doy + 2) / 153;
        uint256 d = doy - (153 * mp + 2) / 5 + 1;
        uint256 m = mp < 10 ? mp + 3 : mp - 9;
        uint256 y = yoe + era * 400 + (m <= 2 ? 1 : 0);
        return string.concat(_two(d), "/", _two(m), "/", y.toString());
    }

    function _two(uint256 v) private pure returns (string memory) {
        return v < 10 ? string.concat("0", v.toString()) : v.toString();
    }
}
