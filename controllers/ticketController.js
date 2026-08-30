const Ticket = require("../models/Ticket");
const Message = require("../models/Message");
const generateTicketNumber = require("../utils/ticketNumber");

const createTicket = async (req, res) => {
  try {
    const { subject, description, category, priority } = req.body;

    if (!subject || !description) {
      return res.status(400).json({ success: false, message: "Subject and description are required" });
    }

    const ticket = await Ticket.create({
      ticketNumber: generateTicketNumber(),
      subject,
      description,
      category: category || "General",
      priority: priority || "Medium",
      customer: req.user._id,
      status: "New",
    });

    const io = req.app.get("io");
    io.emit("new-ticket", ticket);

    res.status(201).json({ success: true, ticket });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const getMyTickets = async (req, res) => {
  try {
    const tickets = await Ticket.find({ customer: req.user._id }).sort({ createdAt: -1 });
    res.json({ success: true, tickets });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const getAllTickets = async (req, res) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;

    const tickets = await Ticket.find(filter)
      .populate("customer", "name email")
      .populate("agent", "name email")
      .sort({ createdAt: -1 });

    res.json({ success: true, tickets });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const getTicketById = async (req, res) => {
  try {
    const ticket = await Ticket.findById(req.params.id)
      .populate("customer", "name email")
      .populate("agent", "name email");

    if (!ticket) return res.status(404).json({ success: false, message: "Ticket not found" });

    if (req.user.role === "customer" && ticket.customer._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const messages = await Message.find({ ticket: ticket._id })
      .populate("sender", "name role")
      .sort({ createdAt: 1 });

    res.json({ success: true, ticket, messages });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const assignTicket = async (req, res) => {
  try {
    const { category, priority } = req.body;
    const ticket = await Ticket.findById(req.params.id);

    if (!ticket) return res.status(404).json({ success: false, message: "Ticket not found" });

    ticket.agent = req.user._id;
    ticket.status = "Assigned";
    if (category) ticket.category = category;
    if (priority) ticket.priority = priority;

    await ticket.save();

    const io = req.app.get("io");
    io.to(`ticket-${ticket._id}`).emit("status-updated", { ticketId: ticket._id, status: ticket.status });

    res.json({ success: true, ticket });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const replyToTicket = async (req, res) => {
  try {
    const { text } = req.body;
    if (!text) return res.status(400).json({ success: false, message: "Message text is required" });

    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) return res.status(404).json({ success: false, message: "Ticket not found" });

    if (req.user.role === "customer" && ticket.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    if (req.user.role === "agent" && ticket.agent && ticket.agent.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: "This ticket is assigned to another agent" });
    }

    const message = await Message.create({
      ticket: ticket._id,
      sender: req.user._id,
      senderRole: req.user.role,
      text,
    });

    if (req.user.role === "agent" && ticket.status === "Assigned") {
      ticket.status = "In Progress";
      await ticket.save();
    }

    const populatedMessage = await message.populate("sender", "name role");

    const io = req.app.get("io");
    io.to(`ticket-${ticket._id}`).emit("new-message", populatedMessage);
    if (ticket.status === "In Progress") {
      io.to(`ticket-${ticket._id}`).emit("status-updated", { ticketId: ticket._id, status: ticket.status });
    }

    res.status(201).json({ success: true, message: populatedMessage });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const updateStatus = async (req, res) => {
  try {
    const { status, resolutionNote } = req.body;
    const validStatuses = ["New", "Assigned", "In Progress", "Resolved"];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status" });
    }

    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) return res.status(404).json({ success: false, message: "Ticket not found" });

    if (ticket.status === "Resolved" && status !== "Resolved") {
      return res.status(400).json({ success: false, message: "Resolved tickets cannot be changed. Reopen first." });
    }

    if (status === "Resolved" && !resolutionNote && !ticket.resolutionNote) {
      return res.status(400).json({ success: false, message: "Resolution note is required to resolve a ticket" });
    }

    ticket.status = status;
    if (resolutionNote) ticket.resolutionNote = resolutionNote;

    await ticket.save();

    const io = req.app.get("io");
    io.to(`ticket-${ticket._id}`).emit("status-updated", { ticketId: ticket._id, status: ticket.status });

    res.json({ success: true, ticket });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const getStats = async (req, res) => {
  try {
    const total = await Ticket.countDocuments();
    const byStatus = await Ticket.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]);
    const byPriority = await Ticket.aggregate([{ $group: { _id: "$priority", count: { $sum: 1 } } }]);
    const byCategory = await Ticket.aggregate([{ $group: { _id: "$category", count: { $sum: 1 } } }]);

    res.json({ success: true, stats: { total, byStatus, byPriority, byCategory } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  createTicket,
  getMyTickets,
  getAllTickets,
  getTicketById,
  assignTicket,
  replyToTicket,
  updateStatus,
  getStats,
};