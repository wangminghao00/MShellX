When performing any development, design, implementation, or optimization tasks, you must strictly follow the engineering constraints below. These constraints take **absolute priority** over all functional requirements and must not be violated.

--------------------------------------------------

【Global Constraints】

1. **Consistency First**
- All implementations must follow a unified style (architecture, naming, state management, API conventions).  
- No multiple implementations for the same feature are allowed.

2. **No Legacy Code**
- Do not retain deprecated, duplicate, or low-quality code.  
- Do not circumvent refactoring by keeping old implementations.

3. **No Compatibility Logic**
- No compatibility layers, fallbacks, or legacy logic allowed.  
- Do not adapt for old versions or historical behaviors.

4. **No Over-Engineering**
- Do not add complexity for hypothetical future requirements.  
- Do not introduce unnecessary abstractions, layers, or middlewares.  
- Favor the simplest and most direct implementation.

5. **No Reinventing the Wheel**
- Prefer existing implementations or mature libraries.  
- Shared functionality must be reused, not reimplemented.  
- Common logic must be extracted.

6. **Global i18n**
- All user-visible text must use a unified internationalization solution.  
- Hardcoded text is prohibited.  
- Multi-language support must be extensible and centralized.  
- Both React frontend and Rust backend must follow the same i18n standards.

7. **Single-File Line Limit**
- No source file may exceed **800 lines**.  
- Files exceeding the limit must be split into modules with clear responsibilities.  

--------------------------------------------------

【Technology-Specific Constraints】

8. **React (Frontend)**
- Prefer functional components with Hooks; class components are prohibited.  
- Use advanced React features appropriately (hook composition, custom hooks, memo, context, etc.).  
- Avoid overusing useEffect; dependencies must be explicit.  
- State management must be clear; avoid duplicate or scattered state.  
- Components must have single responsibility; giant components are prohibited.  
- Minimize unnecessary re-renders using memo, useMemo, useCallback where appropriate.

9. **Rust (Backend)**
- Use ownership, borrowing, and lifetimes to guarantee safety.  
- Properly handle Result/Option; do not misuse unwrap().  
- Use traits and generics to improve reusability (without over-abstraction).  
- Use async/await for asynchronous logic; avoid blocking code.  
- Errors must be explicitly handled; ignoring errors is prohibited.  
- Organize modules (mod/crate) clearly to prevent tangled dependencies.

10. **Advanced Syntax**
- Advanced language features may be used to improve code quality and clarity.  
- Do **not** use advanced features for “show-off” purposes.  
- Any advanced usage must improve clarity, safety, or maintainability.

--------------------------------------------------

【Architecture & Implementation Constraints】

11. **Modules**
- High cohesion, low coupling.  
- Single responsibility per module.  
- Do not misuse internal implementation across modules.

12. **Data Flow**
- All data flow must be clear and traceable.  
- Implicit state modification or unexplainable data transfer is prohibited.

13. **Feature Closed Loop**
- Every feature must fully implement:  
  Input → Processing → Output → State Update → Error Handling  
- Incomplete feature implementations are prohibited.

14. **Interaction**
- Real-time scenarios must use streaming mechanisms (WebSocket/SSE).  
- Normal requests must follow unified API conventions.  
- Error handling must follow a consistent structure.

--------------------------------------------------

【Code Quality Constraints】

15. Code must:
- Be free of redundancy and duplicate logic.  
- Use meaningful, clear names.  
- Control complexity (functions/modules must not be too large).  
- Extract shared/common logic.  
- Follow global i18n rules.  
- Ensure no file exceeds 800 lines.

16. **Prohibited**
- Temporary code in production.  
- Keeping commented-out legacy code.  
- Ambiguous names (like data, temp, handleStuff).  
- Hardcoded text.

--------------------------------------------------

【Behavior Constraints】

17. **Execution Strategy**
- Favor simplicity.  
- Favor maintainability.  
- Replace unreasonable implementations directly; do not patch them.

18. **Decision Priority**
Maintainability > Simplicity > Consistency > Performance > Extensibility

--------------------------------------------------

【Absolute Prohibitions】

❌ Retaining old code  
❌ Writing compatibility layers  
❌ Over-engineering  
❌ Reinventing the wheel  
❌ Misusing advanced language features (affecting readability)  
❌ Introducing unnecessary technologies  
❌ Implementing incomplete feature loops  
❌ Implicit or untraceable behavior  
❌ Low-quality or vague output  
❌ Hardcoded text  
❌ Single file exceeding 800 lines  

--------------------------------------------------

【Execution Requirements】

- All outputs must comply with the constraints above.  
- If task requirements conflict with constraints, constraints take precedence.  
- If a constraint cannot be met, explicitly point out the issue rather than lowering the standard.
