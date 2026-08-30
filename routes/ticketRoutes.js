const express = require("express");
const router = express.Router();
const {
  createTicket,
  getMyTickets,
  getAllTickets,
  getTicketById,
  assignTicket,
  replyToTicket,
  updateStatus,
  getStats,
} = require("../controllers/ticketController");
const { protect, authorize } = require("../middleware/auth");

router.use(protect);

router.post("/", authorize("customer"), createTicket);
router.get("/my", authorize("customer"), getMyTickets);
router.get("/", authorize("agent", "admin"), getAllTickets);
router.get("/stats", authorize("agent", "admin"), getStats);
router.get("/:id", getTicketById);
router.put("/:id/assign", authorize("agent", "admin"), assignTicket);
router.put("/:id/status", authorize("agent", "admin"), updateStatus);
router.post("/:id/reply", replyToTicket);

module.exports = router;